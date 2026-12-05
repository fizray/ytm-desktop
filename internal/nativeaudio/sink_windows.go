//go:build windows

package nativeaudio

import (
	"errors"
	"fmt"
	"io"
	"math"
	"runtime"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

type guid struct {
	Data1 uint32
	Data2 uint16
	Data3 uint16
	Data4 [8]byte
}

type waveFormatEx struct {
	FormatTag      uint16
	Channels       uint16
	SamplesPerSec  uint32
	AvgBytesPerSec uint32
	BlockAlign     uint16
	BitsPerSample  uint16
	ExtraSize      uint16
}

// waveFormatExtensible matches the exact 40-byte C WAVEFORMATEXTENSIBLE layout
// without Go struct padding between ExtraSize and ValidBitsPerSample.
type waveFormatExtensible struct {
	FormatTag          uint16
	Channels           uint16
	SamplesPerSec      uint32
	AvgBytesPerSec     uint32
	BlockAlign         uint16
	BitsPerSample      uint16
	ExtraSize          uint16
	ValidBitsPerSample uint16
	ChannelMask        uint32
	SubFormat          guid
}

const (
	audclntShareModeExclusive       = 1
	audclntStreamFlagsEventCallback = 0x00040000
	audclntBufferFlagsSilent        = 2

	audclntEDeviceInvalidated      = 0x88890004
	audclntEBufferTooLarge         = 0x88890006
	audclntEUnsupportedFormat      = 0x88890008
	audclntEDeviceInUse            = 0x8889000A
	audclntEExclusiveModeNotAllow  = 0x8889000E
	audclntEBufferSizeNotAligned   = 0x88890019

	waitObject0  = 0x00000000
	waitTimeout  = 0x00000102
	waitFailed   = 0xFFFFFFFF
	waitInfinite = 0xFFFFFFFF

	speakerStereoMask = 0x00000003 // SPEAKER_FRONT_LEFT | SPEAKER_FRONT_RIGHT
)

var (
	clsidEnumerator  = guid{0xBCDE0395, 0xE52F, 0x467C, [8]byte{0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E}}
	iidEnumerator    = guid{0xA95664D2, 0x9614, 0x4F35, [8]byte{0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6}}
	iidAudioClient   = guid{0x1CB9AD4C, 0xDBFA, 0x4C32, [8]byte{0xB1, 0x78, 0xC2, 0xF5, 0x68, 0xA7, 0x03, 0xB2}}
	iidRenderClient  = guid{0xF294ACFC, 0x3146, 0x4483, [8]byte{0xA7, 0xBF, 0xAD, 0xDC, 0xA7, 0xC2, 0x60, 0xE2}}
	subtypePCM       = guid{0x00000001, 0x0000, 0x0010, [8]byte{0x80, 0x00, 0x00, 0xAA, 0x00, 0x38, 0x9B, 0x71}}
	subtypeIEEEFloat = guid{0x00000003, 0x0000, 0x0010, [8]byte{0x80, 0x00, 0x00, 0xAA, 0x00, 0x38, 0x9B, 0x71}}

	ole32          = syscall.NewLazyDLL("ole32.dll")
	coInitializeEx = ole32.NewProc("CoInitializeEx")
	coUninitialize = ole32.NewProc("CoUninitialize")
	coCreate       = ole32.NewProc("CoCreateInstance")

	kernel32               = syscall.NewLazyDLL("kernel32.dll")
	createEventW           = kernel32.NewProc("CreateEventW")
	setEventProc           = kernel32.NewProc("SetEvent")
	closeHandleProc        = kernel32.NewProc("CloseHandle")
	waitForSingleObject    = kernel32.NewProc("WaitForSingleObject")
	waitForMultipleObjects = kernel32.NewProc("WaitForMultipleObjects")

	avrtDLL                     = syscall.NewLazyDLL("avrt.dll")
	avSetMmThreadCharacteristics = avrtDLL.NewProc("AvSetMmThreadCharacteristicsW")
	avRevertMmThreadChar        = avrtDLL.NewProc("AvRevertMmThreadCharacteristics")

	winmmDLL        = syscall.NewLazyDLL("winmm.dll")
	timeBeginPeriod = winmmDLL.NewProc("timeBeginPeriod")
	timeEndPeriod   = winmmDLL.NewProc("timeEndPeriod")
)

type formatCandidate struct {
	kind sampleFormat
	ext  *waveFormatExtensible
	pcm  *waveFormatEx
}

func (c formatCandidate) ptr() uintptr {
	if c.ext != nil {
		return uintptr(unsafe.Pointer(c.ext))
	}
	return uintptr(unsafe.Pointer(c.pcm))
}

func exclusiveFormatCandidates() []formatCandidate {
	makeExt := func(bits, validBits uint16, sub guid) *waveFormatExtensible {
		align := uint16(2 * (bits / 8))
		return &waveFormatExtensible{
			FormatTag:          0xFFFE,
			Channels:           2,
			SamplesPerSec:      defaultSampleRate,
			AvgBytesPerSec:     defaultSampleRate * uint32(align),
			BlockAlign:         align,
			BitsPerSample:      bits,
			ExtraSize:          22,
			ValidBitsPerSample: validBits,
			ChannelMask:        speakerStereoMask,
			SubFormat:          sub,
		}
	}
	return []formatCandidate{
		{kind: formatPCM16, ext: makeExt(16, 16, subtypePCM)},
		{kind: formatPCM16, pcm: &waveFormatEx{FormatTag: 1, Channels: 2, SamplesPerSec: defaultSampleRate, AvgBytesPerSec: defaultSampleRate * 4, BlockAlign: 4, BitsPerSample: 16}},
		{kind: formatPCM24In32, ext: makeExt(32, 24, subtypePCM)},
		{kind: formatPCM32, ext: makeExt(32, 32, subtypePCM)},
		{kind: formatFloat32, ext: makeExt(32, 32, subtypeIEEEFloat)},
	}
}

func DrainExclusive(r io.Reader) (uint64, error) {
	return DrainExclusiveWithGain(r, nil, nil, 1, false)
}

func DrainExclusiveControlled(r io.Reader, controls <-chan Control, onFrames func(uint64)) (frames uint64, err error) {
	return DrainExclusiveWithGain(r, controls, onFrames, 1, false)
}

func DrainExclusiveWithGain(r io.Reader, controls <-chan Control, onFrames func(uint64), initialGain float64, initiallyPaused bool) (frames uint64, err error) {
	// Start pumping PCM into the 2-second ring buffer immediately so decoding
	// overlaps with WASAPI COM initialization.
	dataEvent, err := newWinEvent()
	if err != nil {
		return 0, err
	}
	defer dataEvent.close()

	controlEvent, err := newWinEvent()
	if err != nil {
		return 0, err
	}
	defer controlEvent.close()

	ring := newPCMRingBuffer(defaultRingCapacity, dataEvent.signal)
	defer ring.Close()
	ring.startPump(r)

	// Bridge Go controls channel onto a Win32 event so WaitForMultipleObjects
	// wakes immediately for Pause/Resume/SetVolume/Abort with zero polling.
	var ctrlQueue chan Control
	if controls != nil {
		ctrlQueue = make(chan Control, 16)
		stopBridge := make(chan struct{})
		defer close(stopBridge)
		go func() {
			for {
				select {
				case c, ok := <-controls:
					if !ok {
						return
					}
					select {
					case ctrlQueue <- c:
						controlEvent.signal()
					case <-stopBridge:
						if c.Ack != nil {
							c.Ack <- io.ErrClosedPipe
						}
						return
					}
				case <-stopBridge:
					return
				}
			}
		}()
	}

	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	// Boost this render thread via MMCSS ("Pro Audio") for glitch-free scheduling.
	if mmcss := enterMMCSS(); mmcss != 0 {
		defer leaveMMCSS(mmcss)
	}

	hr, _, _ := coInitializeEx.Call(0, 0)
	if int32(hr) < 0 && uint32(hr) != 0x80010106 {
		return 0, fmt.Errorf("CoInitializeEx: 0x%08X", uint32(hr))
	}
	if int32(hr) >= 0 {
		defer coUninitialize.Call()
	}

	var enumerator, device, client, render unsafe.Pointer
	defer func() {
		for _, p := range []unsafe.Pointer{render, client, device, enumerator} {
			if p != nil {
				_ = comCall0(p, 2)
			}
		}
	}()

	if err = createInstance(&clsidEnumerator, &iidEnumerator, &enumerator); err != nil {
		return 0, err
	}
	if hr := comCallHR(enumerator, 4, 0, 0, uintptr(unsafe.Pointer(&device))); int32(hr) < 0 {
		return 0, wrapHRESULT("GetDefaultAudioEndpoint", hr)
	}
	if hr := activateAudioClient(device, &client); int32(hr) < 0 {
		return 0, wrapHRESULT("IMMDevice.Activate", hr)
	}

	cand, err := negotiateExclusiveFormat(client)
	if err != nil {
		return 0, err
	}

	var hAudioEvent uintptr
	eventDriven := false
	client, hAudioEvent, eventDriven, err = initializeExclusiveClient(device, client, cand)
	if err != nil {
		return 0, err
	}
	if hAudioEvent != 0 {
		defer closeHandle(hAudioEvent)
	}

	var bufferFrames uint32
	if hr := comCall1(client, 4, uintptr(unsafe.Pointer(&bufferFrames))); int32(hr) < 0 {
		return 0, wrapHRESULT("IAudioClient.GetBufferSize", hr)
	}
	if bufferFrames == 0 || bufferFrames > 192000 {
		return 0, fmt.Errorf("unexpected WASAPI buffer frame count: %d", bufferFrames)
	}
	if hr := comCall2(client, 14, uintptr(unsafe.Pointer(&iidRenderClient)), uintptr(unsafe.Pointer(&render))); int32(hr) < 0 {
		return 0, wrapHRESULT("IAudioClient.GetService", hr)
	}

	started := false
	defer func() {
		if started {
			stopHR := comCall0(client, 11)
			if err == nil && int32(stopHR) < 0 && stopHR != audclntEDeviceInvalidated {
				err = wrapHRESULT("IAudioClient.Stop", stopHR)
			}
		}
	}()

	currentGain := clampGain(initialGain)
	targetGain := currentGain
	paused := initiallyPaused

	drainControls := func() error {
		if ctrlQueue == nil {
			return nil
		}
		for {
			select {
			case control := <-ctrlQueue:
				var controlErr error
				switch control.Kind {
				case Pause:
					if !paused {
						if started {
							if hr := comCall0(client, 11); int32(hr) < 0 {
								controlErr = wrapHRESULT("IAudioClient.Stop", hr)
							}
						}
						if controlErr == nil {
							paused = true
						}
					}
				case Resume:
					if paused {
						if started {
							if hr := comCall0(client, 10); int32(hr) < 0 {
								controlErr = wrapHRESULT("IAudioClient.Start", hr)
							}
						}
						if controlErr == nil {
							paused = false
						}
					}
				case SetVolume:
					if control.Value < 0 || control.Value > 1 {
						controlErr = errors.New("volume must be between 0 and 1")
					} else {
						targetGain = control.Value
					}
				case Abort:
					if control.Ack != nil {
						control.Ack <- nil
					}
					return io.ErrClosedPipe
				default:
					controlErr = errors.New("unknown native audio control")
				}
				if control.Ack != nil {
					control.Ack <- controlErr
				}
			default:
				return nil
			}
		}
	}

	waitWhilePaused := func() error {
		for paused {
			if err := drainControls(); err != nil {
				return err
			}
			if !paused {
				return nil
			}
			if ctrlQueue == nil {
				return nil
			}
			waitSingle(controlEvent.handle(), waitInfinite)
		}
		return nil
	}

	// Prebuffer a small ~40ms cushion (or 2x device buffer) so the first DMA
	// packet is primed before IAudioClient.Start without perceptible latency.
	prebufferBytes := int(bufferFrames) * pcmFrameBytes * 2
	const minPrebufferBytes = (defaultSampleRate * pcmFrameBytes * 40) / 1000 // 40ms
	if prebufferBytes < minPrebufferBytes {
		prebufferBytes = minPrebufferBytes
	}
	if prebufferBytes > defaultRingCapacity/2 {
		prebufferBytes = defaultRingCapacity / 2
	}

	waitHandles := [2]uintptr{dataEvent.handle(), controlEvent.handle()}
	for {
		if err := drainControls(); err != nil {
			return frames, err
		}
		ready, eof, readErr := ring.Ready(prebufferBytes)
		if ready {
			if readErr != nil && eof {
				return frames, readErr
			}
			break
		}
		waitMultiple(waitHandles[:], 50)
	}

	// Apply any initial volume update cleanly before the very first frame is written.
	currentGain = targetGain

	// Stay stopped if paused before playback began (e.g. seek while paused).
	if err := waitWhilePaused(); err != nil {
		return frames, err
	}

	// Reusable scratch buffer (zero per-packet heap allocations in the render loop).
	pcmScratch := make([]byte, int(bufferFrames)*pcmFrameBytes)
	outFrameBytes := cand.kind.bytesPerFrame()

	var lastReport time.Time
	reportFrames := func(force bool) {
		if onFrames == nil {
			return
		}
		now := time.Now()
		if force || lastReport.IsZero() || now.Sub(lastReport) >= 40*time.Millisecond {
			lastReport = now
			onFrames(frames)
		}
	}

	submitPacket := func(reqFrames uint32) (submitted bool, eof bool, submitErr error) {
		if reqFrames == 0 {
			return false, false, nil
		}
		wantBytes := int(reqFrames) * pcmFrameBytes
		packet := pcmScratch[:wantBytes]
		n, done, readErr := ring.ReadPacket(packet)
		if n == 0 && done {
			if readErr != nil {
				return false, true, readErr
			}
			return false, true, nil
		}
		if n < wantBytes {
			clear(packet[n:])
		}
		var data unsafe.Pointer
		if hr := comCall2(render, 3, uintptr(reqFrames), uintptr(unsafe.Pointer(&data))); int32(hr) < 0 {
			return false, false, wrapHRESULT("IAudioRenderClient.GetBuffer", hr)
		}
		dst := unsafe.Slice((*byte)(data), int(reqFrames)*outFrameBytes)
		if n == 0 {
			// Temporary network underrun before EOF: emit clean digital silence without stalling DMA.
			clear(dst)
		} else {
			convertPCM16Stereo(dst, packet, cand.kind, currentGain, targetGain)
			currentGain = targetGain
		}
		if hr := comCall2(render, 4, uintptr(reqFrames), 0); int32(hr) < 0 {
			return false, false, wrapHRESULT("IAudioRenderClient.ReleaseBuffer", hr)
		}
		runtime.KeepAlive(data)
		if n > 0 {
			frames += uint64(n / pcmFrameBytes)
			reportFrames(done)
		}
		if done && readErr != nil {
			return true, true, readErr
		}
		return true, done, nil
	}

	submitSilentPacket := func(reqFrames uint32) error {
		if reqFrames == 0 {
			return nil
		}
		var data unsafe.Pointer
		if hr := comCall2(render, 3, uintptr(reqFrames), uintptr(unsafe.Pointer(&data))); int32(hr) < 0 {
			return wrapHRESULT("IAudioRenderClient.GetBuffer", hr)
		}
		clear(unsafe.Slice((*byte)(data), int(reqFrames)*outFrameBytes))
		if hr := comCall2(render, 4, uintptr(reqFrames), audclntBufferFlagsSilent); int32(hr) < 0 {
			return wrapHRESULT("IAudioRenderClient.ReleaseBuffer", hr)
		}
		runtime.KeepAlive(data)
		return nil
	}

	// Pre-fill the hardware DMA buffer BEFORE starting the stream.
	submitted, eofReached, err := submitPacket(bufferFrames)
	if err != nil {
		return frames, err
	}
	if !submitted && eofReached {
		return 0, nil
	}

	if hr := comCall0(client, 10); int32(hr) < 0 {
		return frames, wrapHRESULT("IAudioClient.Start", hr)
	}
	started = true

	if eventDriven {
		return runEventDrivenLoop(
			hAudioEvent,
			controlEvent.handle(),
			bufferFrames,
			eofReached,
			&paused,
			drainControls,
			waitWhilePaused,
			submitPacket,
			submitSilentPacket,
			&frames,
		)
	}

	return runTimerDrivenLoop(
		client,
		controlEvent.handle(),
		bufferFrames,
		eofReached,
		&paused,
		drainControls,
		waitWhilePaused,
		submitPacket,
		&frames,
	)
}

func runEventDrivenLoop(
	hAudioEvent uintptr,
	hControlEvent uintptr,
	bufferFrames uint32,
	eofReached bool,
	paused *bool,
	drainControls func() error,
	waitWhilePaused func() error,
	submitPacket func(uint32) (bool, bool, error),
	submitSilentPacket func(uint32) error,
	frames *uint64,
) (uint64, error) {
	handles := [2]uintptr{hAudioEvent, hControlEvent}
	// After EOF, submit one silent packet and wait one final period so the
	// hardware finishes clocking out the last audio packet before Stop().
	eofTailSteps := 0
	if eofReached {
		eofTailSteps = 2
	}
	timeouts := 0

	for {
		if err := drainControls(); err != nil {
			return *frames, err
		}
		if *paused {
			if err := waitWhilePaused(); err != nil {
				return *frames, err
			}
			timeouts = 0
			continue
		}

		res := waitMultiple(handles[:], 2000)
		switch res {
		case waitObject0: // hAudioEvent fired by hardware DMA
			timeouts = 0
			// Handle any concurrently arriving control before touching the render buffer.
			if err := drainControls(); err != nil {
				return *frames, err
			}
			if *paused {
				continue
			}
			if eofTailSteps > 0 {
				eofTailSteps--
				if eofTailSteps == 0 {
					return *frames, nil
				}
				if err := submitSilentPacket(bufferFrames); err != nil {
					return *frames, err
				}
				continue
			}
			submitted, done, err := submitPacket(bufferFrames)
			if err != nil {
				return *frames, err
			}
			if done {
				if !submitted {
					// EOF arrived on an exact packet boundary: submit silence for
					// this callback immediately so DMA never replays stale memory.
					if err := submitSilentPacket(bufferFrames); err != nil {
						return *frames, err
					}
					eofTailSteps = 1
				} else {
					eofTailSteps = 2
				}
			}
		case waitObject0 + 1: // hControlEvent
			continue
		case waitTimeout:
			timeouts++
			if timeouts >= 2 {
				return *frames, fmt.Errorf("WASAPI event wait timed out: %w", ErrDeviceInvalidated)
			}
		default:
			return *frames, fmt.Errorf("WaitForMultipleObjects failed: 0x%08X", res)
		}
	}
}

func runTimerDrivenLoop(
	client unsafe.Pointer,
	hControlEvent uintptr,
	bufferFrames uint32,
	eofReached bool,
	paused *bool,
	drainControls func() error,
	waitWhilePaused func() error,
	submitPacket func(uint32) (bool, bool, error),
	frames *uint64,
) (uint64, error) {
	if timeBeginPeriod.Find() == nil {
		timeBeginPeriod.Call(1)
		defer timeEndPeriod.Call(1)
	}

	bufferMs := int(uint64(bufferFrames)*1000/defaultSampleRate)
	sleepMs := uint32(bufferMs / 3)
	if sleepMs < 2 {
		sleepMs = 2
	}
	if sleepMs > 20 {
		sleepMs = 20
	}

	var eofDeadline time.Time
	if eofReached {
		eofDeadline = time.Now().Add(time.Duration(bufferMs+50) * time.Millisecond)
	}

	for {
		if err := drainControls(); err != nil {
			return *frames, err
		}
		if *paused {
			if err := waitWhilePaused(); err != nil {
				return *frames, err
			}
			continue
		}

		var padding uint32
		if hr := comCall1(client, 6, uintptr(unsafe.Pointer(&padding))); int32(hr) < 0 {
			return *frames, wrapHRESULT("IAudioClient.GetCurrentPadding", hr)
		}
		if eofReached {
			if padding == 0 || time.Now().After(eofDeadline) {
				return *frames, nil
			}
		} else if padding < bufferFrames {
			avail := bufferFrames - padding
			_, done, err := submitPacket(avail)
			if err != nil {
				return *frames, err
			}
			if done {
				eofReached = true
				eofDeadline = time.Now().Add(time.Duration(bufferMs+50) * time.Millisecond)
			}
		}

		waitSingle(hControlEvent, sleepMs)
	}
}

func activateAudioClient(device unsafe.Pointer, out *unsafe.Pointer) uint32 {
	return comCallHR(device, 3, uintptr(unsafe.Pointer(&iidAudioClient)), 23, 0, uintptr(unsafe.Pointer(out)))
}

func negotiateExclusiveFormat(client unsafe.Pointer) (formatCandidate, error) {
	var lastHR uint32 = audclntEUnsupportedFormat
	for _, cand := range exclusiveFormatCandidates() {
		hr := comCallHR(client, 7, audclntShareModeExclusive, cand.ptr(), 0)
		runtime.KeepAlive(cand.ext)
		runtime.KeepAlive(cand.pcm)
		if hr == 0 { // S_OK
			return cand, nil
		}
		lastHR = hr
	}
	return formatCandidate{}, fmt.Errorf("IAudioClient.IsFormatSupported (48 kHz stereo exclusive): %w (0x%08X)", ErrUnsupportedFormat, lastHR)
}

func initializeExclusiveClient(device, client unsafe.Pointer, cand formatCandidate) (unsafe.Pointer, uintptr, bool, error) {
	var defPeriod, minPeriod int64
	if hr := comCallHR(client, 9, uintptr(unsafe.Pointer(&defPeriod)), uintptr(unsafe.Pointer(&minPeriod))); int32(hr) < 0 || defPeriod <= 0 {
		defPeriod = 100000 // 10ms fallback
	}

	// Try event-driven exclusive mode first (hardware DMA clock, zero timer drift).
	hnsPeriod := defPeriod
	hr := comCallHR(client, 3, audclntShareModeExclusive, audclntStreamFlagsEventCallback, uintptr(hnsPeriod), uintptr(hnsPeriod), cand.ptr(), 0)
	if hr == audclntEBufferSizeNotAligned {
		var alignedFrames uint32
		if szHR := comCall1(client, 4, uintptr(unsafe.Pointer(&alignedFrames))); int32(szHR) >= 0 && alignedFrames > 0 {
			alignedHns := int64(math.Round(10000000.0 * float64(alignedFrames) / float64(defaultSampleRate)))
			_ = comCall0(client, 2)
			client = nil
			if actHR := activateAudioClient(device, &client); int32(actHR) < 0 {
				return nil, 0, false, wrapHRESULT("IMMDevice.Activate", actHR)
			}
			hr = comCallHR(client, 3, audclntShareModeExclusive, audclntStreamFlagsEventCallback, uintptr(alignedHns), uintptr(alignedHns), cand.ptr(), 0)
		}
	}
	if int32(hr) >= 0 {
		hEvent, evErr := createAutoResetEvent()
		if evErr == nil {
			if setHR := comCall1(client, 13, hEvent); int32(setHR) >= 0 {
				runtime.KeepAlive(cand.ext)
				runtime.KeepAlive(cand.pcm)
				return client, hEvent, true, nil
			}
			closeHandle(hEvent)
		}
	}

	// Do not fall back to timer-driven mode if the endpoint rejected exclusive
	// access itself (busy, disabled, disconnected, unsupported format).
	switch hr {
	case audclntEDeviceInUse, audclntEExclusiveModeNotAllow, audclntEDeviceInvalidated, audclntEUnsupportedFormat:
		return client, 0, false, wrapHRESULT("IAudioClient.Initialize", hr)
	}

	// Fallback: timer-driven exclusive mode with 50ms buffer and GetCurrentPadding.
	if client != nil {
		_ = comCall0(client, 2)
		client = nil
	}
	if actHR := activateAudioClient(device, &client); int32(actHR) < 0 {
		return nil, 0, false, wrapHRESULT("IMMDevice.Activate", actHR)
	}
	hnsBuf := defPeriod * 4
	if hnsBuf < 500000 {
		hnsBuf = 500000 // 50ms
	}
	hr = comCallHR(client, 3, audclntShareModeExclusive, 0, uintptr(hnsBuf), 0, cand.ptr(), 0)
	if hr == audclntEBufferSizeNotAligned {
		var alignedFrames uint32
		if szHR := comCall1(client, 4, uintptr(unsafe.Pointer(&alignedFrames))); int32(szHR) >= 0 && alignedFrames > 0 {
			alignedHns := int64(math.Round(10000000.0 * float64(alignedFrames) / float64(defaultSampleRate)))
			_ = comCall0(client, 2)
			client = nil
			if actHR := activateAudioClient(device, &client); int32(actHR) < 0 {
				return nil, 0, false, wrapHRESULT("IMMDevice.Activate", actHR)
			}
			hr = comCallHR(client, 3, audclntShareModeExclusive, 0, uintptr(alignedHns), 0, cand.ptr(), 0)
		}
	}
	runtime.KeepAlive(cand.ext)
	runtime.KeepAlive(cand.pcm)
	if int32(hr) < 0 {
		return client, 0, false, wrapHRESULT("IAudioClient.Initialize", hr)
	}
	return client, 0, false, nil
}

func enterMMCSS() uintptr {
	if avSetMmThreadCharacteristics.Find() != nil {
		return 0
	}
	name, err := syscall.UTF16PtrFromString("Pro Audio")
	if err != nil {
		return 0
	}
	var taskIndex uint32
	h, _, _ := avSetMmThreadCharacteristics.Call(uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&taskIndex)))
	if h != 0 {
		return h
	}
	name, err = syscall.UTF16PtrFromString("Audio")
	if err != nil {
		return 0
	}
	h, _, _ = avSetMmThreadCharacteristics.Call(uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&taskIndex)))
	return h
}

func leaveMMCSS(handle uintptr) {
	if handle != 0 && avRevertMmThreadChar.Find() == nil {
		avRevertMmThreadChar.Call(handle)
	}
}

type winEvent struct {
	mu     sync.Mutex
	h      uintptr
	closed bool
}

func newWinEvent() (*winEvent, error) {
	h, err := createAutoResetEvent()
	if err != nil {
		return nil, err
	}
	return &winEvent{h: h}, nil
}

func (e *winEvent) handle() uintptr {
	return e.h
}

func (e *winEvent) signal() {
	e.mu.Lock()
	if !e.closed && e.h != 0 {
		setEventProc.Call(e.h)
	}
	e.mu.Unlock()
}

func (e *winEvent) close() {
	e.mu.Lock()
	if !e.closed && e.h != 0 {
		e.closed = true
		closeHandleProc.Call(e.h)
		e.h = 0
	}
	e.mu.Unlock()
}

func createAutoResetEvent() (uintptr, error) {
	h, _, err := createEventW.Call(0, 0, 0, 0)
	if h == 0 {
		return 0, fmt.Errorf("CreateEventW: %w", err)
	}
	return h, nil
}

func closeHandle(h uintptr) {
	if h != 0 {
		closeHandleProc.Call(h)
	}
}

func waitSingle(h uintptr, timeoutMs uint32) uint32 {
	r, _, _ := waitForSingleObject.Call(h, uintptr(timeoutMs))
	return uint32(r)
}

func waitMultiple(handles []uintptr, timeoutMs uint32) uint32 {
	r, _, _ := waitForMultipleObjects.Call(uintptr(len(handles)), uintptr(unsafe.Pointer(&handles[0])), 0, uintptr(timeoutMs))
	runtime.KeepAlive(handles)
	return uint32(r)
}

func wrapHRESULT(op string, hr uint32) error {
	switch hr {
	case audclntEUnsupportedFormat:
		return fmt.Errorf("%s: %w (0x%08X)", op, ErrUnsupportedFormat, hr)
	case audclntEDeviceInUse:
		return fmt.Errorf("%s: %w (0x%08X)", op, ErrDeviceInUse, hr)
	case audclntEExclusiveModeNotAllow:
		return fmt.Errorf("%s: %w (0x%08X)", op, ErrExclusiveNotAllowed, hr)
	case audclntEDeviceInvalidated:
		return fmt.Errorf("%s: %w (0x%08X)", op, ErrDeviceInvalidated, hr)
	default:
		return fmt.Errorf("%s: HRESULT 0x%08X", op, hr)
	}
}

func createInstance(clsid, iid *guid, out *unsafe.Pointer) error {
	hr, _, _ := coCreate.Call(uintptr(unsafe.Pointer(clsid)), 0, 1, uintptr(unsafe.Pointer(iid)), uintptr(unsafe.Pointer(out)))
	runtime.KeepAlive(clsid)
	runtime.KeepAlive(iid)
	runtime.KeepAlive(out)
	if int32(hr) < 0 {
		return fmt.Errorf("CoCreateInstance: 0x%08X", uint32(hr))
	}
	return nil
}

func comCallHR(object unsafe.Pointer, slot int, args ...uintptr) uint32 {
	vtbl := *(*unsafe.Pointer)(object)
	method := *(*uintptr)(unsafe.Add(vtbl, uintptr(slot)*unsafe.Sizeof(uintptr(0))))
	all := make([]uintptr, 0, len(args)+1)
	all = append(all, uintptr(object))
	all = append(all, args...)
	hr, _, _ := syscall.SyscallN(method, all...)
	runtime.KeepAlive(object)
	runtime.KeepAlive(vtbl)
	return uint32(hr)
}

func comCall0(object unsafe.Pointer, slot int) uint32 {
	vtbl := *(*unsafe.Pointer)(object)
	method := *(*uintptr)(unsafe.Add(vtbl, uintptr(slot)*unsafe.Sizeof(uintptr(0))))
	hr, _, _ := syscall.SyscallN(method, uintptr(object))
	runtime.KeepAlive(object)
	runtime.KeepAlive(vtbl)
	return uint32(hr)
}

func comCall1(object unsafe.Pointer, slot int, a1 uintptr) uint32 {
	vtbl := *(*unsafe.Pointer)(object)
	method := *(*uintptr)(unsafe.Add(vtbl, uintptr(slot)*unsafe.Sizeof(uintptr(0))))
	hr, _, _ := syscall.SyscallN(method, uintptr(object), a1)
	runtime.KeepAlive(object)
	runtime.KeepAlive(vtbl)
	return uint32(hr)
}

func comCall2(object unsafe.Pointer, slot int, a1, a2 uintptr) uint32 {
	vtbl := *(*unsafe.Pointer)(object)
	method := *(*uintptr)(unsafe.Add(vtbl, uintptr(slot)*unsafe.Sizeof(uintptr(0))))
	hr, _, _ := syscall.SyscallN(method, uintptr(object), a1, a2)
	runtime.KeepAlive(object)
	runtime.KeepAlive(vtbl)
	return uint32(hr)
}
