//go:build windows

package integrations

import (
	"context"
	"fmt"
	"io"
	"strconv"
	"sync"
	"time"

	"golang.org/x/sys/windows"
	"ytmusic-desktop/internal/model"
)

type DiscordStatus struct {
	Configured bool   `json:"configured"`
	Connected  bool   `json:"connected"`
	Error      string `json:"error,omitempty"`
}
type DiscordPresence struct {
	ClientID    string
	Choice      string
	Playing     bool
	Track       model.Item
	Position    float64
	ShowButtons bool
	Quality     string
}
type Discord struct {
	mu       sync.Mutex
	status   DiscordStatus
	clientID string
}

func NewDiscord() *Discord               { return &Discord{} }
func (d *Discord) Status() DiscordStatus { d.mu.Lock(); defer d.mu.Unlock(); return d.status }
func (d *Discord) Set(ctx context.Context, p DiscordPresence) {
	if p.ClientID == "" {
		d.mu.Lock()
		d.status = DiscordStatus{}
		d.mu.Unlock()
		return
	}
	d.mu.Lock()
	d.status.Configured = true
	d.clientID = p.ClientID
	d.mu.Unlock()
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		var err error
		for attempt := 0; attempt < 3; attempt++ {
			err = d.send(ctx, p)
			if err == nil {
				break
			}
			if attempt < 2 {
				select {
				case <-ctx.Done():
					err = ctx.Err()
					attempt = 2
				case <-time.After(250 * time.Millisecond):
				}
			}
		}
		d.mu.Lock()
		defer d.mu.Unlock()
		if err != nil {
			d.status.Connected = false
			d.status.Error = err.Error()
		} else {
			d.status.Connected = true
			d.status.Error = ""
		}
	}()
}
func (d *Discord) send(ctx context.Context, p DiscordPresence) error {
	var pipe windows.Handle
	var err error
	for i := 0; i < 10; i++ {
		select {
		case <-ctx.Done():
			return ctx.Err()
		default:
		}
		name := `\\.\pipe\discord-ipc-` + strconv.Itoa(i)
		pipe, err = windows.CreateFile(windows.StringToUTF16Ptr(name), windows.GENERIC_READ|windows.GENERIC_WRITE, 0, nil, windows.OPEN_EXISTING, 0, 0)
		if err == nil {
			break
		}
	}
	if err != nil {
		return fmt.Errorf("Discord IPC unavailable: %w", err)
	}
	defer windows.CloseHandle(pipe)
	hand, e := encodeDiscordFrame(0, struct {
		V        int    `json:"v"`
		ClientID string `json:"client_id"`
	}{1, p.ClientID})
	if e != nil {
		return e
	}
	if e = pipeWrite(pipe, hand); e != nil {
		return e
	}
	if _, e = pipeRead(pipe); e != nil {
		return e
	}
	var activity any = nil
	if p.Playing {
		t := p.Track
		details := t.Title
		state := t.Artist
		switch p.Choice {
		case "artist":
			details = t.Artist
			state = "Listening to YouTube Music"
		case "app":
			details = "Listening to YouTube Music"
			state = ""
		}
		if p.Quality != "" {
			if state != "" {
				state += " • "
			}
			state += p.Quality
		}
		a := map[string]any{"details": details, "state": state, "timestamps": map[string]any{"start": time.Now().Unix() - int64(p.Position)}}
		if p.ShowButtons {
			a["buttons"] = []any{map[string]string{"label": "Open YouTube Music", "url": "https://music.youtube.com/watch?v=" + t.ID}}
		}
		activity = a
	}
	frame, e := encodeDiscordFrame(1, map[string]any{"cmd": "SET_ACTIVITY", "args": map[string]any{"pid": windows.GetCurrentProcessId(), "activity": activity}, "nonce": strconv.FormatInt(time.Now().UnixNano(), 10)})
	if e != nil {
		return e
	}
	if e = pipeWrite(pipe, frame); e != nil {
		return e
	}
	_, e = pipeRead(pipe)
	return e
}
func pipeWrite(h windows.Handle, b []byte) error {
	for len(b) > 0 {
		var n uint32
		if e := windows.WriteFile(h, b, &n, nil); e != nil {
			return e
		}
		if n == 0 {
			return io.ErrShortWrite
		}
		b = b[n:]
	}
	return nil
}
func pipeRead(h windows.Handle) ([]byte, error) {
	head := make([]byte, 8)
	if e := pipeReadFull(h, head); e != nil {
		return nil, e
	}
	_, n, e := decodeDiscordFrameHeader(head)
	if e != nil {
		return nil, e
	}
	b := make([]byte, n)
	if e = pipeReadFull(h, b); e != nil {
		return nil, e
	}
	return b, nil
}
func pipeReadFull(h windows.Handle, b []byte) error {
	for len(b) > 0 {
		var n uint32
		if e := windows.ReadFile(h, b, &n, nil); e != nil {
			return e
		}
		if n == 0 {
			return io.ErrUnexpectedEOF
		}
		b = b[n:]
	}
	return nil
}
func (d *Discord) Clear() {
	d.mu.Lock()
	id := d.clientID
	d.clientID = ""
	d.mu.Unlock()
	if id == "" {
		d.mu.Lock()
		d.status = DiscordStatus{}
		d.mu.Unlock()
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		err := d.send(ctx, DiscordPresence{ClientID: id})
		d.mu.Lock()
		defer d.mu.Unlock()
		d.status = DiscordStatus{}
		if err != nil {
			d.status.Error = err.Error()
		}
	}()
}
