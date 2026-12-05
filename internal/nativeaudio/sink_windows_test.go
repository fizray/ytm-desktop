//go:build windows

package nativeaudio

import (
	"bytes"
	"errors"
	"io"
	"strings"
	"sync"
	"testing"
	"time"
	"unsafe"
)

func TestWaveFormatExtensibleLayout(t *testing.T) {
	var wf waveFormatExtensible
	if sz := unsafe.Sizeof(wf); sz != 40 {
		t.Fatalf("sizeof(waveFormatExtensible) = %d, want 40", sz)
	}
	checks := []struct {
		name string
		got  uintptr
		want uintptr
	}{
		{"FormatTag", unsafe.Offsetof(wf.FormatTag), 0},
		{"Channels", unsafe.Offsetof(wf.Channels), 2},
		{"SamplesPerSec", unsafe.Offsetof(wf.SamplesPerSec), 4},
		{"AvgBytesPerSec", unsafe.Offsetof(wf.AvgBytesPerSec), 8},
		{"BlockAlign", unsafe.Offsetof(wf.BlockAlign), 12},
		{"BitsPerSample", unsafe.Offsetof(wf.BitsPerSample), 14},
		{"ExtraSize", unsafe.Offsetof(wf.ExtraSize), 16},
		{"ValidBitsPerSample", unsafe.Offsetof(wf.ValidBitsPerSample), 18},
		{"ChannelMask", unsafe.Offsetof(wf.ChannelMask), 20},
		{"SubFormat", unsafe.Offsetof(wf.SubFormat), 24},
	}
	for _, c := range checks {
		if c.got != c.want {
			t.Fatalf("offsetof(%s) = %d, want %d", c.name, c.got, c.want)
		}
	}
}

func skipIfNoExclusiveEndpoint(t *testing.T, err error) {
	t.Helper()
	if err == nil {
		return
	}
	if errors.Is(err, ErrDeviceInUse) || errors.Is(err, ErrExclusiveNotAllowed) || errors.Is(err, ErrUnsupportedFormat) || strings.Contains(err.Error(), "0x80070490") {
		t.Skipf("no usable exclusive audio endpoint in this environment: %v", err)
	}
}

func TestDrainExclusiveRealTimePacing(t *testing.T) {
	// 0.500s of 48 kHz stereo PCM16 digital silence.
	const wantFrames = 24000
	silence := make([]byte, wantFrames*pcmFrameBytes)

	started := time.Now()
	frames, err := DrainExclusive(bytes.NewReader(silence))
	elapsed := time.Since(started)
	skipIfNoExclusiveEndpoint(t, err)
	if err != nil {
		t.Fatalf("DrainExclusive failed: %v", err)
	}
	if frames != wantFrames {
		t.Fatalf("submitted %d frames, want %d", frames, wantFrames)
	}
	// Real-time playback of 500ms audio should finish close to 500ms (with small
	// WASAPI init + tail drain overhead), not >850ms like timer-drift underruns.
	if elapsed < 420*time.Millisecond || elapsed > 850*time.Millisecond {
		t.Fatalf("0.5s audio took %s; want real-time pacing between 420ms and 850ms", elapsed)
	}
	t.Logf("0.5s silent exclusive playback completed in %s (%d frames)", elapsed, frames)
}

func TestDrainExclusivePauseVolumeAndAbortWhilePaused(t *testing.T) {
	// 3s of digital silence so playback stays active during control checks.
	silence := make([]byte, 3*defaultSampleRate*pcmFrameBytes)
	controls := make(chan Control, 8)
	done := make(chan error, 1)
	go func() {
		_, err := DrainExclusiveWithGain(bytes.NewReader(silence), controls, nil, 0.8, false)
		done <- err
	}()

	send := func(kind ControlKind, val float64) error {
		ack := make(chan error, 1)
		controls <- Control{Kind: kind, Value: val, Ack: ack}
		select {
		case err := <-ack:
			return err
		case err := <-done:
			skipIfNoExclusiveEndpoint(t, err)
			return err
		case <-time.After(2 * time.Second):
			t.Fatalf("control %d timed out", kind)
			return nil
		}
	}

	time.Sleep(80 * time.Millisecond)
	if err := send(SetVolume, 0.25); err != nil {
		skipIfNoExclusiveEndpoint(t, err)
		t.Fatalf("SetVolume failed: %v", err)
	}
	if err := send(Pause, 0); err != nil {
		t.Fatalf("Pause failed: %v", err)
	}
	if err := send(SetVolume, 0.5); err != nil {
		t.Fatalf("SetVolume while paused failed: %v", err)
	}

	abortStart := time.Now()
	if err := send(Abort, 0); err != nil {
		t.Fatalf("Abort while paused failed: %v", err)
	}
	select {
	case err := <-done:
		if !errors.Is(err, io.ErrClosedPipe) {
			t.Fatalf("abort exit err = %v, want io.ErrClosedPipe", err)
		}
	case <-time.After(1 * time.Second):
		t.Fatal("DrainExclusiveWithGain did not exit promptly after Abort while paused")
	}
	if elapsed := time.Since(abortStart); elapsed > 300*time.Millisecond {
		t.Fatalf("Abort while paused took %s, want <300ms", elapsed)
	}
}

func TestWinEventConcurrentSignalAndClose(t *testing.T) {
	for iter := 0; iter < 50; iter++ {
		ev, err := newWinEvent()
		if err != nil {
			t.Fatal(err)
		}
		var wg sync.WaitGroup
		wg.Add(4)
		for g := 0; g < 4; g++ {
			go func() {
				defer wg.Done()
				for i := 0; i < 100; i++ {
					ev.signal()
				}
			}()
		}
		ev.close()
		ev.close() // idempotent close
		ev.signal()
		wg.Wait()
	}
}
