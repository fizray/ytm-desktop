package nativeaudio

import (
	"encoding/binary"
	"errors"
	"math"
	"strings"
)

type ControlKind uint8

const (
	Pause ControlKind = iota + 1
	Resume
	SetVolume
	Abort
)

type Control struct {
	Kind  ControlKind
	Value float64
	Ack   chan error
}

type sampleFormat uint8

const (
	formatPCM16 sampleFormat = iota + 1
	formatPCM24In32
	formatPCM32
	formatFloat32
)

func (f sampleFormat) bytesPerFrame() int {
	switch f {
	case formatPCM16:
		return 4
	case formatPCM24In32, formatPCM32, formatFloat32:
		return 8
	default:
		return 4
	}
}

func clampGain(gain float64) float64 {
	if gain < 0 {
		return 0
	}
	if gain > 1 {
		return 1
	}
	return gain
}

func ScalePCM16Stereo(samples []byte, gain float64) {
	gain = clampGain(gain)
	if gain == 1 {
		return
	}
	if gain == 0 {
		clear(samples)
		return
	}
	for i := 0; i+1 < len(samples); i += 2 {
		value := int16(binary.LittleEndian.Uint16(samples[i : i+2]))
		scaled := math.Round(float64(value) * gain)
		if scaled > math.MaxInt16 {
			scaled = math.MaxInt16
		} else if scaled < math.MinInt16 {
			scaled = math.MinInt16
		}
		binary.LittleEndian.PutUint16(samples[i:i+2], uint16(int16(scaled)))
	}
}

// convertPCM16Stereo scales stereo PCM16 frames from src with a smooth linear
// gain ramp from startGain to endGain (eliminating zipper noise on volume
// changes) and writes them to dst in the negotiated WASAPI device format.
func convertPCM16Stereo(dst, src []byte, format sampleFormat, startGain, endGain float64) {
	frames := len(src) / pcmFrameBytes
	if frames <= 0 {
		return
	}
	startGain = clampGain(startGain)
	endGain = clampGain(endGain)

	// Fast path: unity gain PCM16 -> PCM16 is a bit-exact memcpy.
	if format == formatPCM16 && startGain == 1 && endGain == 1 {
		copy(dst, src[:frames*pcmFrameBytes])
		return
	}
	// Fast path: muted output.
	if startGain == 0 && endGain == 0 {
		clear(dst[:frames*format.bytesPerFrame()])
		return
	}

	step := 0.0
	if frames > 1 && startGain != endGain {
		step = (endGain - startGain) / float64(frames-1)
	}

	switch format {
	case formatPCM16:
		for f := 0; f < frames; f++ {
			g := startGain + step*float64(f)
			si := f * 4
			for ch := 0; ch < 2; ch++ {
				off := si + ch*2
				v := int16(binary.LittleEndian.Uint16(src[off : off+2]))
				scaled := math.Round(float64(v) * g)
				if scaled > math.MaxInt16 {
					scaled = math.MaxInt16
				} else if scaled < math.MinInt16 {
					scaled = math.MinInt16
				}
				binary.LittleEndian.PutUint16(dst[off:off+2], uint16(int16(scaled)))
			}
		}
	case formatPCM24In32:
		// 24-bit valid PCM left-aligned in a 32-bit container (low 8 bits zeroed).
		const max24 = (1 << 23) - 1
		const min24 = -(1 << 23)
		for f := 0; f < frames; f++ {
			g := startGain + step*float64(f)
			si := f * 4
			di := f * 8
			for ch := 0; ch < 2; ch++ {
				v := int16(binary.LittleEndian.Uint16(src[si+ch*2 : si+ch*2+2]))
				s24 := math.Round(float64(v) * 256.0 * g)
				if s24 > max24 {
					s24 = max24
				} else if s24 < min24 {
					s24 = min24
				}
				binary.LittleEndian.PutUint32(dst[di+ch*4:di+ch*4+4], uint32(int32(s24)<<8))
			}
		}
	case formatPCM32:
		for f := 0; f < frames; f++ {
			g := startGain + step*float64(f)
			si := f * 4
			di := f * 8
			for ch := 0; ch < 2; ch++ {
				v := int16(binary.LittleEndian.Uint16(src[si+ch*2 : si+ch*2+2]))
				s32 := math.Round(float64(v) * 65536.0 * g)
				if s32 > math.MaxInt32 {
					s32 = math.MaxInt32
				} else if s32 < math.MinInt32 {
					s32 = math.MinInt32
				}
				binary.LittleEndian.PutUint32(dst[di+ch*4:di+ch*4+4], uint32(int32(s32)))
			}
		}
	case formatFloat32:
		const inv32768 = 1.0 / 32768.0
		for f := 0; f < frames; f++ {
			g := startGain + step*float64(f)
			si := f * 4
			di := f * 8
			for ch := 0; ch < 2; ch++ {
				v := int16(binary.LittleEndian.Uint16(src[si+ch*2 : si+ch*2+2]))
				sample := float32(float64(v) * inv32768 * g)
				if sample > 1 {
					sample = 1
				} else if sample < -1 {
					sample = -1
				}
				binary.LittleEndian.PutUint32(dst[di+ch*4:di+ch*4+4], math.Float32bits(sample))
			}
		}
	}
}

// Sentinel errors returned when the Windows audio endpoint rejects exclusive mode.
var (
	ErrUnsupportedFormat     = errors.New("exclusive audio format is not supported by the output device")
	ErrDeviceInUse           = errors.New("audio device is in use by another application")
	ErrExclusiveNotAllowed   = errors.New("exclusive mode is disabled for this audio device in Windows settings")
	ErrDeviceInvalidated     = errors.New("audio device was disconnected or changed")
)

// FriendlyError converts a native audio error into a concise user-facing reason
// without leaking paths or raw URLs.
func FriendlyError(err error) string {
	if err == nil {
		return ""
	}
	switch {
	case errors.Is(err, ErrUnsupportedFormat):
		return ErrUnsupportedFormat.Error()
	case errors.Is(err, ErrDeviceInUse):
		return ErrDeviceInUse.Error()
	case errors.Is(err, ErrExclusiveNotAllowed):
		return ErrExclusiveNotAllowed.Error()
	case errors.Is(err, ErrDeviceInvalidated):
		return ErrDeviceInvalidated.Error()
	}
	msg := err.Error()
	switch {
	case strings.Contains(msg, "0x88890008"):
		return ErrUnsupportedFormat.Error()
	case strings.Contains(msg, "0x8889000A"):
		return ErrDeviceInUse.Error()
	case strings.Contains(msg, "0x8889000E"):
		return ErrExclusiveNotAllowed.Error()
	case strings.Contains(msg, "0x88890004"):
		return ErrDeviceInvalidated.Error()
	case strings.Contains(msg, "only on Windows"):
		return msg
	default:
		return "WASAPI exclusive device error"
	}
}
