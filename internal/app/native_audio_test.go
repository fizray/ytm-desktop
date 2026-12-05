package app

import (
	"encoding/binary"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"strings"
	"testing"
	"time"

	"ytmusic-desktop/internal/nativeaudio"
)

func TestNativeAudioControlsSeekPositionAndStop(t *testing.T) {
	if _, err := execLookPathFFmpeg(); err != nil {
		t.Skip("ffmpeg unavailable")
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/audio/fixture" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "audio/wav")
		_, _ = w.Write(testToneWAV(3 * 48000))
	}))
	defer server.Close()
	controller := &nativeAudioController{drain: pacedTestDrain}
	if err := controller.start(server.URL+"/api/audio/fixture", 3); err != nil {
		t.Fatal(err)
	}
	waitNativeState(t, controller, "playing")
	time.Sleep(45 * time.Millisecond)
	if err := controller.pause(); err != nil {
		t.Fatal(err)
	}
	pausedAt := controller.snapshot().Position
	time.Sleep(70 * time.Millisecond)
	if got := controller.snapshot().Position; got != pausedAt {
		t.Fatalf("position advanced while paused: %.3f -> %.3f", pausedAt, got)
	}
	if err := controller.resume(); err != nil {
		t.Fatal(err)
	}
	if err := controller.setVolume(0.25); err != nil {
		t.Fatal(err)
	}
	if got := controller.snapshot().Volume; got != 0.25 {
		t.Fatalf("volume = %.2f, want 0.25", got)
	}
	if err := controller.pause(); err != nil {
		t.Fatal(err)
	}
	if err := controller.seek(1); err != nil {
		t.Fatal(err)
	}
	waitNativeState(t, controller, "paused")
	if got := controller.snapshot().State; got != "paused" {
		t.Fatalf("seek changed paused state to %q", got)
	}
	if got := controller.snapshot().Position; got < 1 {
		t.Fatalf("position after seek = %.3f, want >= 1", got)
	}
	stopStarted := time.Now()
	controller.stop()
	if elapsed := time.Since(stopStarted); elapsed > 2*time.Second {
		t.Fatalf("stop took %s; want it to finish within 2s", elapsed)
	}
	if got := controller.snapshot().State; got != "stopped" {
		t.Fatalf("state after stop = %q", got)
	}
}

func TestNativeAudioStartWithSeekAndMetadata(t *testing.T) {
	if _, err := execLookPathFFmpeg(); err != nil {
		t.Skip("ffmpeg unavailable")
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/audio/fixture" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "audio/wav")
		_, _ = w.Write(testToneWAV(3 * 48000))
	}))
	defer server.Close()
	controller := &nativeAudioController{drain: pacedTestDrain}
	if err := controller.start(server.URL+"/api/audio/fixture", 3, 1.2); err != nil {
		t.Fatal(err)
	}
	controller.setStreamInfo("audio/webm; codecs=\"opus\"", 160000, "48000", 2)
	waitNativeState(t, controller, "playing")
	snap := controller.snapshot()
	if snap.Position < 1.2 {
		t.Fatalf("position = %.3f, want >= 1.2", snap.Position)
	}
	if snap.Mime != "audio/webm; codecs=\"opus\"" || snap.Bitrate != 160000 || snap.SampleRate != "48000" || snap.Channels != 2 {
		t.Fatalf("stream metadata mismatch: %+v", snap)
	}
	controller.stop()
	waitNativeState(t, controller, "stopped")
}

func TestNativeAudioPreStartVolumeAndFriendlyError(t *testing.T) {
	if _, err := execLookPathFFmpeg(); err != nil {
		t.Skip("ffmpeg unavailable")
	}
	releaseHTTP := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		<-releaseHTTP
		w.Header().Set("Content-Type", "audio/wav")
		_, _ = w.Write(testToneWAV(48000))
	}))
	defer server.Close()

	var observedGain float64
	controller := &nativeAudioController{
		drain: func(r io.Reader, _ <-chan nativeaudio.Control, _ func(uint64), initialGain float64, _ bool) (uint64, error) {
			observedGain = initialGain
			return 0, nativeaudio.ErrUnsupportedFormat
		},
	}
	if err := controller.start(server.URL+"/api/audio/fixture", 1); err != nil {
		t.Fatal(err)
	}
	// Setting volume while HTTP/FFmpeg is still starting must not block.
	volStart := time.Now()
	if err := controller.setVolume(0.42); err != nil {
		t.Fatalf("setVolume during starting failed: %v", err)
	}
	if elapsed := time.Since(volStart); elapsed > 200*time.Millisecond {
		t.Fatalf("setVolume during starting blocked for %s", elapsed)
	}
	close(releaseHTTP)

	waitNativeState(t, controller, "error")
	if observedGain != 0.42 {
		t.Fatalf("drain initialGain = %.2f, want 0.42", observedGain)
	}
	snap := controller.snapshot()
	if !strings.Contains(snap.Error, "not supported") || !strings.Contains(snap.Error, "shared WebView fallback is available") {
		t.Fatalf("unexpected exclusive error message: %q", snap.Error)
	}
}

func execLookPathFFmpeg() (string, error) { return exec.LookPath("ffmpeg") }

func waitNativeState(t *testing.T, c *nativeAudioController, state string) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if got := c.snapshot().State; got == state {
			return
		}
		if got := c.snapshot().State; got == "error" {
			t.Fatalf("native audio failed: %s", c.snapshot().Error)
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for native audio state %q; got %q", state, c.snapshot().State)
}

func testToneWAV(frames int) []byte {
	pcm := make([]byte, frames*4)
	data := append([]byte(nil), []byte("RIFF")...)
	data = append(data, make([]byte, 4)...)
	data = append(data, []byte("WAVEfmt ")...)
	data = append(data, 16, 0, 0, 0, 1, 0, 2, 0)
	data = appendLE32(data, 48000)
	data = appendLE32(data, 192000)
	data = append(data, 4, 0, 16, 0)
	data = append(data, []byte("data")...)
	data = appendLE32(data, uint32(len(pcm)))
	data = append(data, pcm...)
	binary.LittleEndian.PutUint32(data[4:8], uint32(len(data)-8))
	return data
}

func appendLE32(b []byte, v uint32) []byte {
	return append(b, byte(v), byte(v>>8), byte(v>>16), byte(v>>24))
}

func pacedTestDrain(r io.Reader, controls <-chan nativeaudio.Control, onFrames func(uint64), _ float64, initiallyPaused bool) (uint64, error) {
	var frames uint64
	paused := initiallyPaused
	for {
		if paused {
			control := <-controls
			switch control.Kind {
			case nativeaudio.Resume:
				paused = false
			case nativeaudio.Abort:
				if control.Ack != nil {
					control.Ack <- nil
				}
				return frames, io.ErrClosedPipe
			default:
				if control.Ack != nil {
					control.Ack <- nil
				}
			}
			if control.Ack != nil {
				control.Ack <- nil
			}
			continue
		}
		select {
		case control := <-controls:
			switch control.Kind {
			case nativeaudio.Pause:
				paused = true
			case nativeaudio.Abort:
				if control.Ack != nil {
					control.Ack <- nil
				}
				return frames, io.ErrClosedPipe
			case nativeaudio.SetVolume:
				if control.Value < 0 || control.Value > 1 {
					if control.Ack != nil {
						control.Ack <- errors.New("volume range")
					}
					continue
				}
			}
			if control.Ack != nil {
				control.Ack <- nil
			}
		case <-time.After(10 * time.Millisecond):
			buf := make([]byte, 1920)
			n, err := io.ReadFull(r, buf)
			frames += uint64(n / 4)
			onFrames(frames)
			if err == io.EOF || err == io.ErrUnexpectedEOF {
				return frames, nil
			}
			if err != nil {
				return frames, err
			}
		}
	}
}
