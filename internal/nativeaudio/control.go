package nativeaudio

import (
	"encoding/binary"
	"math"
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

func ScalePCM16Stereo(samples []byte, gain float64) {
	if gain < 0 {
		gain = 0
	} else if gain > 1 {
		gain = 1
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
