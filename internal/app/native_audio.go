package app

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"

	"ytmusic-desktop/internal/nativeaudio"
)

type nativeAudioStatus struct {
	State      string  `json:"state"`
	OutputMode string  `json:"outputMode"`
	Fallback   string  `json:"fallback"`
	Input      string  `json:"input"`
	Output     string  `json:"output"`
	Resampled  bool    `json:"resampled"`
	Position   float64 `json:"position"`
	Duration   float64 `json:"duration"`
	Volume     float64 `json:"volume"`
	VolumeMode string  `json:"volumeMode"`
	SeekMode   string  `json:"seekMode"`
	Mime       string  `json:"mime,omitempty"`
	Bitrate    int     `json:"bitrate,omitempty"`
	SampleRate string  `json:"sampleRate,omitempty"`
	Channels   int     `json:"channels,omitempty"`
	Error      string  `json:"error,omitempty"`
}

type nativeAudioController struct {
	op         sync.Mutex
	mu         sync.Mutex
	cancel     context.CancelFunc
	controls   chan nativeaudio.Control
	done       chan struct{}
	streamURL  string
	ffmpeg     string
	generation uint64
	status     nativeAudioStatus
	drain      func(io.Reader, <-chan nativeaudio.Control, func(uint64), float64, bool) (uint64, error)
}

func (c *nativeAudioController) setStreamInfo(mime string, bitrate int, sampleRate string, channels int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.status.Mime = mime
	c.status.Bitrate = bitrate
	c.status.SampleRate = sampleRate
	c.status.Channels = channels
}

func (c *nativeAudioController) start(rawURL string, duration float64, seek ...float64) error {
	u, err := url.Parse(rawURL)
	if err != nil || u.Scheme != "http" || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost" && u.Hostname() != "::1") || !strings.HasPrefix(u.Path, "/api/audio/") || duration < 0 {
		return errors.New("native audio requires the local audio relay URL")
	}
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		return errors.New("FFmpeg is unavailable; shared WebView playback remains available")
	}
	initialSeek := 0.0
	if len(seek) > 0 && seek[0] > 0 {
		initialSeek = seek[0]
		if duration > 0 && initialSeek > duration {
			initialSeek = duration
		}
	}
	c.op.Lock()
	defer c.op.Unlock()
	c.stopCurrent()
	c.mu.Lock()
	c.generation++
	generation := c.generation
	ctx, cancel := context.WithCancel(context.Background())
	c.cancel = cancel
	c.controls = make(chan nativeaudio.Control, 8)
	c.done = make(chan struct{})
	c.streamURL, c.ffmpeg = rawURL, ffmpeg
	c.status = nativeAudioStatus{State: "starting", OutputMode: "exclusive", Fallback: "shared-webview-available", Input: "relay; decoded by FFmpeg", Output: "PCM16 stereo 48000 Hz", Resampled: true, Position: initialSeek, Duration: duration, Volume: 1, VolumeMode: "software PCM gain", SeekMode: "decode from relay start; discard to target"}
	controls, done := c.controls, c.done
	c.mu.Unlock()
	go c.run(ctx, generation, ffmpeg, rawURL, initialSeek, 1, false, controls, done)
	return nil
}

func (c *nativeAudioController) run(ctx context.Context, generation uint64, ffmpeg, rawURL string, seek, volume float64, initiallyPaused bool, controls <-chan nativeaudio.Control, done chan struct{}) {
	defer close(done)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		c.finish(generation, err)
		return
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		c.finish(generation, err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		c.finish(generation, errors.New("local audio relay rejected playback"))
		return
	}
	args := []string{"-hide_banner", "-loglevel", "error", "-i", "pipe:0"}
	if seek > 0 {
		args = append(args, "-ss", strconv.FormatFloat(seek, 'f', 3, 64))
	}
	args = append(args, "-vn", "-f", "s16le", "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "2", "pipe:1")
	cmd := exec.CommandContext(ctx, ffmpeg, args...)
	// CommandContext kills FFmpeg on cancellation, but on Windows os/exec may
	// still be waiting for its stdin-copy goroutine to finish writing into the
	// child pipe. Bound that cleanup wait so Stop and seek cannot hang forever.
	cmd.WaitDelay = 250 * time.Millisecond
	cmd.Stdin = resp.Body
	cmd.Stderr = io.Discard
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		c.finish(generation, errors.New("FFmpeg output pipe could not be created"))
		return
	}
	if err = cmd.Start(); err != nil {
		c.finish(generation, errors.New("FFmpeg could not start"))
		return
	}
	if initiallyPaused {
		c.setState(generation, "paused", "")
	} else {
		c.setState(generation, "playing", "")
	}
	drain := c.drain
	if drain == nil {
		drain = nativeaudio.DrainExclusiveWithGain
	}
	_, sinkErr := drain(stdout, controls, func(frames uint64) { c.setPosition(generation, seek+float64(frames)/48000) }, volume, initiallyPaused)
	if sinkErr != nil {
		_ = stdout.Close()
		if ctx.Err() == nil && cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		_ = resp.Body.Close()
	}
	waitErr := cmd.Wait()
	if ctx.Err() != nil {
		c.finish(generation, nil)
		return
	}
	if sinkErr != nil || waitErr != nil {
		c.finish(generation, errors.New("exclusive playback failed; shared WebView fallback is available"))
		return
	}
	c.finish(generation, nil)
}

func (c *nativeAudioController) stop() {
	c.op.Lock()
	defer c.op.Unlock()
	c.stopCurrent()
	c.mu.Lock()
	c.status.State = "stopped"
	c.status.Position = 0
	c.mu.Unlock()
}

func (c *nativeAudioController) stopCurrent() {
	c.mu.Lock()
	cancel, controls, done := c.cancel, c.controls, c.done
	c.cancel, c.controls, c.done = nil, nil, nil
	c.generation++
	c.mu.Unlock()
	if controls != nil {
		select {
		case controls <- nativeaudio.Control{Kind: nativeaudio.Abort}:
		default:
		}
	}
	if cancel != nil {
		cancel()
	}
	if done != nil {
		<-done
	}
}

func (c *nativeAudioController) control(kind nativeaudio.ControlKind, value float64) error {
	c.mu.Lock()
	controls, done, generation := c.controls, c.done, c.generation
	c.mu.Unlock()
	if controls == nil || done == nil {
		return errors.New("native audio is not active")
	}
	ack := make(chan error, 1)
	select {
	case controls <- nativeaudio.Control{Kind: kind, Value: value, Ack: ack}:
	case <-done:
		return errors.New("native audio ended")
	}
	select {
	case err := <-ack:
		if err != nil {
			return err
		}
	case <-done:
		return errors.New("native audio ended")
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.generation != generation {
		return errors.New("native audio session changed")
	}
	switch kind {
	case nativeaudio.Pause:
		c.status.State = "paused"
	case nativeaudio.Resume:
		c.status.State = "playing"
	case nativeaudio.SetVolume:
		c.status.Volume = value
	}
	return nil
}

func (c *nativeAudioController) pause() error  { return c.control(nativeaudio.Pause, 0) }
func (c *nativeAudioController) resume() error { return c.control(nativeaudio.Resume, 0) }
func (c *nativeAudioController) setVolume(value float64) error {
	if value < 0 || value > 1 {
		return errors.New("volume must be between 0 and 1")
	}
	return c.control(nativeaudio.SetVolume, value)
}

func (c *nativeAudioController) seek(position float64) error {
	c.op.Lock()
	defer c.op.Unlock()
	c.mu.Lock()
	if c.cancel == nil || position < 0 || position > c.status.Duration {
		c.mu.Unlock()
		return errors.New("seek position is outside the active track")
	}
	rawURL, ffmpeg, duration, volume, wasPaused := c.streamURL, c.ffmpeg, c.status.Duration, c.status.Volume, c.status.State == "paused"
	mime, bitrate, sampleRate, channels := c.status.Mime, c.status.Bitrate, c.status.SampleRate, c.status.Channels
	c.mu.Unlock()
	if ffmpeg == "" {
		return errors.New("FFmpeg is unavailable")
	}
	c.stopCurrent()
	c.mu.Lock()
	c.generation++
	generation := c.generation
	ctx, cancel := context.WithCancel(context.Background())
	c.cancel, c.controls, c.done = cancel, make(chan nativeaudio.Control, 8), make(chan struct{})
	c.status.State, c.status.Position = "starting", position
	c.status.Duration, c.status.Volume = duration, volume
	c.status.Mime, c.status.Bitrate, c.status.SampleRate, c.status.Channels = mime, bitrate, sampleRate, channels
	controls, done := c.controls, c.done
	c.mu.Unlock()
	go c.run(ctx, generation, ffmpeg, rawURL, position, volume, wasPaused, controls, done)
	return nil
}

func (c *nativeAudioController) setState(generation uint64, state, message string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if generation != c.generation {
		return
	}
	c.status.State, c.status.Error = state, message
}

func (c *nativeAudioController) finish(generation uint64, err error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if generation != c.generation || c.status.State == "stopped" {
		return
	}
	if err != nil {
		c.status.State = "error"
		c.status.Error = err.Error()
	} else {
		c.status.State = "ended"
	}
}

func (c *nativeAudioController) snapshot() nativeAudioStatus {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.status
}

func (c *nativeAudioController) setPosition(generation uint64, position float64) {
	c.mu.Lock()
	if c.generation == generation {
		c.status.Position = position
	}
	c.mu.Unlock()
}

func nativeAudioRequestTimeout() time.Duration { return 45 * time.Second }
