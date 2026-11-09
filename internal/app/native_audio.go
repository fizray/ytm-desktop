package app

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os/exec"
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
	Error      string  `json:"error,omitempty"`
}

type nativeAudioController struct {
	mu         sync.Mutex
	cancel     context.CancelFunc
	status     nativeAudioStatus
	generation uint64
}

func (c *nativeAudioController) start(rawURL string) error {
	u, err := url.Parse(rawURL)
	if err != nil || u.Scheme != "http" || (u.Hostname() != "127.0.0.1" && u.Hostname() != "localhost" && u.Hostname() != "::1") || !strings.HasPrefix(u.Path, "/api/audio/") {
		return errors.New("native audio requires the local audio relay URL")
	}
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		return errors.New("FFmpeg is unavailable; shared WebView playback remains available")
	}
	c.mu.Lock()
	if c.cancel != nil {
		c.cancel()
	}
	c.generation++
	generation := c.generation
	ctx, cancel := context.WithCancel(context.Background())
	c.cancel = cancel
	c.status = nativeAudioStatus{State: "starting", OutputMode: "exclusive", Fallback: "shared-webview", Input: "relay; decoded by FFmpeg", Output: "PCM16 stereo 48000 Hz", Resampled: true}
	c.mu.Unlock()
	go c.run(ctx, generation, ffmpeg, rawURL)
	return nil
}

func (c *nativeAudioController) run(ctx context.Context, generation uint64, ffmpeg, rawURL string) {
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
	cmd := exec.CommandContext(ctx, ffmpeg, "-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-vn", "-f", "s16le", "-acodec", "pcm_s16le", "-ar", "48000", "-ac", "2", "pipe:1")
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
	c.setState(generation, "playing", "")
	_, sinkErr := nativeaudio.DrainExclusive(stdout)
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
	c.mu.Lock()
	if c.cancel != nil {
		c.cancel()
		c.cancel = nil
	}
	c.generation++
	c.status.State = "stopped"
	c.status.Position = 0
	c.mu.Unlock()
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

func nativeAudioRequestTimeout() time.Duration { return 45 * time.Second }
