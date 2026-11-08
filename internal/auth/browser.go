package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
	"ytmusic-desktop/internal/music"
)

type Browser struct {
	Dir     string
	mu      sync.Mutex
	port    int
	running bool
	profile string
	process *os.Process
}

func (b *Browser) Start() error {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.running {
		return errors.New("Jendela login sudah dibuka. Selesaikan login lalu pilih Periksa login")
	}
	executable, err := os.Executable()
	if err != nil {
		return errors.New("Lokasi aplikasi tidak dapat ditemukan")
	}
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return err
	}
	port := l.Addr().(*net.TCPAddr).Port
	l.Close()
	profile, err := os.MkdirTemp(b.Dir, "login-")
	if err != nil {
		return err
	}
	cmd := exec.Command(executable, "--login-window", "--data-dir", b.Dir, "--login-profile", profile, "--login-port", fmt.Sprint(port))
	// Same application binary, restricted to a login-only WebView2 window.
	// It has no account APIs, bindings or access to the main application profile.
	if err = cmd.Start(); err != nil {
		return errors.New("Jendela login tidak dapat dibuka")
	}
	b.port = port
	b.running = true
	b.profile = profile
	b.process = cmd.Process
	go func() {
		_ = cmd.Wait()
		b.mu.Lock()
		if b.port == port {
			b.running = false
		}
		b.mu.Unlock()
	}()
	return nil
}

// Close touches only the debugging endpoint and temporary profile created by this instance.
// Never terminates or deletes a user's ordinary browser profile.
func (b *Browser) Close() error {
	b.mu.Lock()
	port, running, profile, process := b.port, b.running, b.profile, b.process
	b.mu.Unlock()
	if running {
		ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
		defer cancel()
		req, _ := http.NewRequestWithContext(ctx, "GET", fmt.Sprintf("http://127.0.0.1:%d/json/version", port), nil)
		res, err := (&http.Client{Timeout: 3 * time.Second}).Do(req)
		if err == nil {
			var info struct {
				WebSocket string `json:"webSocketDebuggerUrl"`
			}
			_ = json.NewDecoder(res.Body).Decode(&info)
			res.Body.Close()
			if info.WebSocket != "" {
				conn, _, e := websocket.Dial(ctx, info.WebSocket, nil)
				if e == nil {
					_ = wsjson.Write(ctx, conn, map[string]any{"id": 2, "method": "Browser.close"})
					conn.CloseNow()
				}
			}
		}
	}
	b.mu.Lock()
	b.running = false
	b.profile = ""
	b.process = nil
	b.mu.Unlock()
	if process != nil {
		_ = process.Kill()
	}
	if profile == "" {
		return nil
	}
	base, err := filepath.Abs(b.Dir)
	if err != nil {
		return err
	}
	target, err := filepath.Abs(profile)
	if err != nil {
		return err
	}
	relative, err := filepath.Rel(base, target)
	if err != nil || filepath.Dir(relative) != "." || !strings.HasPrefix(filepath.Base(relative), "login-") {
		return errors.New("Profil login berada di luar direktori aplikasi")
	}
	// Edge can take a moment to release profile files. A failed cleanup remains an explicit error.
	for attempt := 0; attempt < 8; attempt++ {
		if err = os.RemoveAll(target); err == nil {
			return nil
		}
		time.Sleep(150 * time.Millisecond)
	}
	return errors.New("Profil login belum dapat dibersihkan; tutup jendela login yang tersisa")
}

func (b *Browser) Capture(ctx context.Context) (music.Session, error) {
	b.mu.Lock()
	port, running := b.port, b.running
	b.mu.Unlock()
	if !running {
		return music.Session{}, errors.New("Buka login Google terlebih dahulu")
	}
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "GET", fmt.Sprintf("http://127.0.0.1:%d/json/version", port), nil)
	client := &http.Client{Timeout: 5 * time.Second}
	res, err := client.Do(req)
	if err != nil {
		b.mu.Lock()
		b.running = false
		b.mu.Unlock()
		return music.Session{}, errors.New("Jendela login sudah ditutup. Buka kembali untuk masuk")
	}
	defer res.Body.Close()
	var info struct {
		WebSocket string `json:"webSocketDebuggerUrl"`
	}
	if json.NewDecoder(res.Body).Decode(&info) != nil || info.WebSocket == "" {
		return music.Session{}, errors.New("Koneksi jendela login belum siap")
	}
	conn, _, err := websocket.Dial(ctx, info.WebSocket, nil)
	if err != nil {
		return music.Session{}, errors.New("Koneksi login tidak dapat dibuka")
	}
	defer conn.CloseNow()
	if err = wsjson.Write(ctx, conn, map[string]any{"id": 1, "method": "Storage.getCookies", "params": map[string]any{}}); err != nil {
		return music.Session{}, err
	}
	var response struct {
		ID     int             `json:"id"`
		Error  json.RawMessage `json:"error"`
		Result struct {
			Cookies []struct {
				Name    string  `json:"name"`
				Value   string  `json:"value"`
				Domain  string  `json:"domain"`
				Expires float64 `json:"expires"`
			} `json:"cookies"`
		} `json:"result"`
	}
	for {
		if err = wsjson.Read(ctx, conn, &response); err != nil {
			return music.Session{}, errors.New("Sesi browser belum dapat dibaca")
		}
		if response.ID == 1 {
			break
		}
	}
	if len(response.Error) > 0 {
		return music.Session{}, errors.New("Browser menolak pembacaan sesi")
	}
	parts := []string{}
	seen := map[string]bool{}
	for _, cookie := range response.Result.Cookies {
		domain := strings.TrimPrefix(cookie.Domain, ".")
		if domain != "youtube.com" && domain != "music.youtube.com" {
			continue
		}
		if cookie.Expires > 0 && cookie.Expires < float64(time.Now().Unix()) {
			continue
		}
		if seen[cookie.Name] {
			continue
		}
		seen[cookie.Name] = true
		parts = append(parts, cookie.Name+"="+cookie.Value)
	}
	cookies := strings.Join(parts, "; ")
	if !strings.Contains(cookies, "SAPISID=") && !strings.Contains(cookies, "__Secure-3PAPISID=") {
		return music.Session{}, errors.New("Belum ada sesi Google. Selesaikan login di jendela browser")
	}
	return music.Session{Cookies: cookies, SavedAt: time.Now()}, nil
}
