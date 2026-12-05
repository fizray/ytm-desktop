package app

import (
	"context"
	"errors"
	"fmt"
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
	op           sync.Mutex
	mu           sync.Mutex
	cancel       context.CancelFunc
	controls     chan nativeaudio.Control
	done         chan struct{}
	streamURL    string
	ffmpeg       string
	generation   uint64
	hasVolume    bool
	volume       float64
	drainStarted bool
	pendingPause bool
	status       nativeAudioStatus
	drain        func(io.Reader, <-chan nativeaudio.Control, func(uint64), float64, bool) (uint64, error)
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
	initialVolume := 1.0
	if c.hasVolume {
		initialVolume = c.volume
	} else {
		c.volume = initialVolume
	}
	c.drainStarted = false
	c.pendingPause = false
	c.status = nativeAudioStatus{
		State:      "starting",
		OutputMode: "exclusive",
		Fallback:   "shared-webview-available",
		Input:      "relay; decoded by FFmpeg",
		Output:     "PCM16 stereo 48000 Hz",
		Resampled:  true,
		Position:   initialSeek,
		Duration:   duration,
		Volume:     initialVolume,
		VolumeMode: "software PCM gain",
		SeekMode:   "decode from relay start; discard to target",
	}
	controls, done := c.controls, c.done
	c.mu.Unlock()
	go c.run(ctx, generation, ffmpeg, rawURL, initialSeek, controls, done)
	return nil
}

func (c *nativeAudioController) run(ctx context.Context, generation uint64, ffmpeg, rawURL string, seek float64, controls <-chan nativeaudio.Control, done chan struct{}) {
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

	args := []string{
		"-hide_banner",
		"-loglevel", "error",
		"-probesize", "131072",
		"-analyzeduration", "250000",
		"-fflags", "+nobuffer",
		"-i", "pipe:0",
	}
	if seek > 0 {
		args = append(args, "-ss", strconv.FormatFloat(seek, 'f', 3, 64))
	}
	args = append(args,
		"-vn",
		"-f", "s16le",
		"-acodec", "pcm_s16le",
		"-ar", "48000",
		"-ac", "2",
		"-flush_packets", "1",
		"pipe:1",
	)
	cmd := exec.CommandContext(ctx, ffmpeg, args...)
	configureNativeDecoderCmd(cmd)
	cmd.WaitDelay = 250 * time.Millisecond
	cmd.Stderr = io.Discard
	stdin, err := cmd.StdinPipe()
	if err != nil {
		c.finish(generation, errors.New("FFmpeg input pipe could not be created"))
		return
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		_ = stdin.Close()
		c.finish(generation, errors.New("FFmpeg output pipe could not be created"))
		return
	}
	if err = cmd.Start(); err != nil {
		_ = stdin.Close()
		c.finish(generation, errors.New("FFmpeg could not start"))
		return
	}

	// Read ahead up to 2 MiB from the local audio relay so the relay immediately
	// prefetches subsequent 1 MiB upstream chunks while FFmpeg decodes chunk 1,
	// preventing mid-track stalls and allowing instant cancellation on stop/seek.
	pumpCtx, pumpCancel := context.WithCancel(ctx)
	pumpDone := startBufferedPipe(pumpCtx, pumpCancel, resp.Body, stdin)
	defer func() {
		pumpCancel()
		_ = stdin.Close()
		_ = resp.Body.Close()
		<-pumpDone
	}()

	c.mu.Lock()
	if generation != c.generation {
		c.mu.Unlock()
		_ = stdout.Close()
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		_ = cmd.Wait()
		return
	}
	c.drainStarted = true
	volume := c.volume
	initiallyPaused := c.pendingPause
	if initiallyPaused {
		c.status.State = "paused"
	} else {
		c.status.State = "playing"
	}
	c.status.Error = ""
	c.mu.Unlock()

	drain := c.drain
	if drain == nil {
		drain = nativeaudio.DrainExclusiveWithGain
	}
	_, sinkErr := drain(stdout, controls, func(frames uint64) { c.setPosition(generation, seek+float64(frames)/48000) }, volume, initiallyPaused)
	if sinkErr != nil {
		pumpCancel()
		_ = stdin.Close()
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
	if sinkErr != nil {
		reason := nativeaudio.FriendlyError(sinkErr)
		c.finish(generation, fmt.Errorf("exclusive playback failed (%s); shared WebView fallback is available", reason))
		return
	}
	if waitErr != nil {
		c.finish(generation, errors.New("exclusive playback failed (decoder error); shared WebView fallback is available"))
		return
	}
	c.finish(generation, nil)
}

// startBufferedPipe asynchronously buffers up to 2 MiB (32 x 64 KiB) between an
// HTTP response body and FFmpeg's stdin pipe so relay chunk fetches overlap with
// playback and cancellation closes stdin immediately.
func startBufferedPipe(ctx context.Context, cancel context.CancelFunc, src io.ReadCloser, dst io.WriteCloser) <-chan struct{} {
	const (
		chunkSize = 64 * 1024
		queueCap  = 32 // 2 MiB read-ahead
	)
	chunks := make(chan []byte, queueCap)
	done := make(chan struct{})

	go func() {
		defer close(chunks)
		for {
			buf := make([]byte, chunkSize)
			n, err := src.Read(buf)
			if n > 0 {
				select {
				case chunks <- buf[:n]:
				case <-ctx.Done():
					return
				}
			}
			if err != nil {
				return
			}
		}
	}()

	go func() {
		defer close(done)
		defer cancel()
		defer dst.Close()
		for {
			select {
			case <-ctx.Done():
				return
			case chunk, ok := <-chunks:
				if !ok {
					return
				}
				if _, err := dst.Write(chunk); err != nil {
					return
				}
			}
		}
	}()

	return done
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
	c.drainStarted = false
	c.pendingPause = false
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
		c.volume = value
		c.hasVolume = true
	}
	return nil
}

func (c *nativeAudioController) pause() error {
	c.mu.Lock()
	if c.controls == nil || c.done == nil {
		c.mu.Unlock()
		return errors.New("native audio is not active")
	}
	if !c.drainStarted {
		c.pendingPause = true
		c.status.State = "paused"
		c.mu.Unlock()
		return nil
	}
	c.mu.Unlock()
	return c.control(nativeaudio.Pause, 0)
}

func (c *nativeAudioController) resume() error {
	c.mu.Lock()
	if c.controls == nil || c.done == nil {
		c.mu.Unlock()
		return errors.New("native audio is not active")
	}
	if !c.drainStarted {
		c.pendingPause = false
		c.status.State = "starting"
		c.mu.Unlock()
		return nil
	}
	c.mu.Unlock()
	return c.control(nativeaudio.Resume, 0)
}

func (c *nativeAudioController) setVolume(value float64) error {
	if value < 0 || value > 1 {
		return errors.New("volume must be between 0 and 1")
	}
	c.mu.Lock()
	if c.controls == nil || c.done == nil {
		c.mu.Unlock()
		return errors.New("native audio is not active")
	}
	c.volume = value
	c.hasVolume = true
	c.status.Volume = value
	if !c.drainStarted {
		c.mu.Unlock()
		return nil
	}
	c.mu.Unlock()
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
	c.volume = volume
	c.hasVolume = true
	c.drainStarted = false
	c.pendingPause = wasPaused
	c.status.State, c.status.Position = "starting", position
	c.status.Duration, c.status.Volume = duration, volume
	c.status.Mime, c.status.Bitrate, c.status.SampleRate, c.status.Channels = mime, bitrate, sampleRate, channels
	controls, done := c.controls, c.done
	c.mu.Unlock()
	go c.run(ctx, generation, ffmpeg, rawURL, position, controls, done)
	return nil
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
