package artwork

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

type memoryVault struct {
	mu      sync.Mutex
	secrets map[string][]byte
}

func newMemoryVault() *memoryVault {
	return &memoryVault{secrets: map[string][]byte{}}
}

func (v *memoryVault) SaveSecret(name string, val any) error {
	b, err := json.Marshal(val)
	if err != nil {
		return err
	}
	v.mu.Lock()
	v.secrets[name] = b
	v.mu.Unlock()
	return nil
}

func (v *memoryVault) LoadSecret(name string, dst any) error {
	v.mu.Lock()
	b, ok := v.secrets[name]
	v.mu.Unlock()
	if !ok {
		return os.ErrNotExist
	}
	return json.Unmarshal(b, dst)
}

func (v *memoryVault) DeleteSecret(name string) error {
	v.mu.Lock()
	delete(v.secrets, name)
	v.mu.Unlock()
	return nil
}

func TestSpotifyCanvasUnconfiguredIsNoOp(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
	}))
	defer server.Close()

	p := newSpotifyCanvasWithVault(newMemoryVault())
	p.TokenURL = server.URL + "/token"
	p.SearchURL = server.URL + "/search"
	p.PathfinderURL = server.URL + "/pathfinder"
	p.AllowLocalHTTP = true

	if p.Connected() {
		t.Fatal("fresh provider should not be connected")
	}
	_, err := p.Lookup(context.Background(), Query{Title: "Song", Artist: "Artist"})
	if err != ErrNotConfigured {
		t.Fatalf("got err=%v, want ErrNotConfigured", err)
	}
	if calls.Load() != 0 {
		t.Fatalf("unconfigured provider made %d network requests", calls.Load())
	}
}

func TestSpotifyCanvasConfigureValidationAndDisconnect(t *testing.T) {
	vault := newMemoryVault()
	p := newSpotifyCanvasWithVault(vault)

	for _, bad := range []struct{ spDC, cookie, tok string }{
		{"", "", ""},
		{"short", "", ""},
		{"AQBvalidcookie\r\nInjected: 1", "", ""},
		{"", "", "token with space"},
	} {
		if err := p.ConfigureSession(bad.spDC, bad.cookie, bad.tok); err == nil {
			t.Fatalf("accepted invalid credentials: %+v", bad)
		} else if strings.Contains(err.Error(), "AQBvalidcookie") {
			t.Fatalf("error leaked secret: %v", err)
		}
	}

	if err := p.ConfigureSession("", "other=1; sp_dc=AQB_fixture_session_cookie_12345; sp_key=ignore", ""); err != nil {
		t.Fatalf("ConfigureSession failed: %v", err)
	}
	if !p.Connected() {
		t.Fatal("provider should be connected")
	}
	// Reload from vault to prove persistence under spotify-canvas.
	reloaded := newSpotifyCanvasWithVault(vault)
	if !reloaded.Connected() || reloaded.session.SpDC != "AQB_fixture_session_cookie_12345" {
		t.Fatalf("persisted session mismatch: %+v", reloaded.session)
	}

	if err := p.Disconnect(); err != nil {
		t.Fatalf("Disconnect failed: %v", err)
	}
	if p.Connected() {
		t.Fatal("still connected after Disconnect")
	}
	var check SpotifySession
	if err := vault.LoadSecret(spotifySecretName, &check); err == nil {
		t.Fatalf("secret not deleted from vault: %+v", check)
	}
}

func TestSpotifyCanvasLookupPathfinderAndCanvazFallback(t *testing.T) {
	var pathfinderFail atomic.Bool
	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/token":
			if r.Header.Get("Cookie") != "sp_dc=AQB_fixture_cookie_999999" {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			_, _ = w.Write([]byte(`{"accessToken":"fixture_bearer_token","accessTokenExpirationTimestampMs":4102444800000,"isAnonymous":false,"clientId":"cid-1"}`))
		case "/search":
			if r.Header.Get("Authorization") != "Bearer fixture_bearer_token" {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			_, _ = w.Write([]byte(`{"tracks":{"items":[{"id":"track123","uri":"spotify:track:track123","name":"Midnight City","artists":[{"name":"M83"}],"album":{"name":"Hurry Up, We're Dreaming"}}]}}`))
		case "/pathfinder":
			if pathfinderFail.Load() {
				http.Error(w, "server error", http.StatusBadGateway)
				return
			}
			_, _ = w.Write([]byte(`{"data":{"trackUnion":{"canvas":{"url":"` + server.URL + `/clip-pathfinder.mp4","type":"VIDEO_LOOPING"}}}}`))
		case "/canvaz":
			body, _ := io.ReadAll(r.Body)
			if !bytes.Contains(body, []byte("spotify:track:track123")) {
				t.Errorf("protobuf request missing track URI: %x", body)
			}
			var entry bytes.Buffer
			appendProtoString(&entry, 1, "canvas-id-1")
			appendProtoString(&entry, 2, server.URL+"/clip-canvaz.cnvs.mp4")
			appendProtoString(&entry, 5, "spotify:track:track123")
			var resp bytes.Buffer
			appendProtoBytes(&resp, 1, entry.Bytes())
			_, _ = w.Write(resp.Bytes())
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	p := newSpotifyCanvasWithVault(newMemoryVault())
	p.HTTP = server.Client()
	p.TokenURL = server.URL + "/token"
	p.SearchURL = server.URL + "/search"
	p.PathfinderURL = server.URL + "/pathfinder"
	p.CanvazURL = server.URL + "/canvaz"
	p.AllowLocalHTTP = true
	if err := p.ConfigureSession("AQB_fixture_cookie_999999", "", ""); err != nil {
		t.Fatal(err)
	}

	got, err := p.Lookup(context.Background(), Query{Title: "Midnight City", Artist: "M83", Album: "Hurry Up, We're Dreaming"})
	if err != nil || got.MotionURL != server.URL+"/clip-pathfinder.mp4" || got.MotionStatus != "available" {
		t.Fatalf("pathfinder lookup failed: %+v %v", got, err)
	}
	if st := p.Status(); !st.Connected || st.LastError != "" {
		t.Fatalf("unexpected status after success: %+v", st)
	}

	// Now force Pathfinder failure and verify canvaz-cache protobuf fallback works.
	pathfinderFail.Store(true)
	got, err = p.Lookup(context.Background(), Query{Title: "Midnight City", Artist: "M83"})
	if err != nil || got.MotionURL != server.URL+"/clip-canvaz.cnvs.mp4" {
		t.Fatalf("canvaz protobuf fallback failed: %+v %v", got, err)
	}
}

func TestSpotifyCanvasDegradesGracefullyOnExpiredSessionAndMetered(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer server.Close()

	p := newSpotifyCanvasWithVault(newMemoryVault())
	p.HTTP = server.Client()
	p.TokenURL = server.URL + "/token"
	p.AllowLocalHTTP = true
	if err := p.ConfigureSession("AQB_expired_cookie_123456", "", ""); err != nil {
		t.Fatal(err)
	}

	// Metered policy skips Spotify network completely.
	svc := New([]Provider{p}, Config{
		Priority:         []string{"spotify"},
		Metered:          true,
		DisableOnMetered: true,
	})
	res, statuses := svc.Lookup(context.Background(), Query{Title: "Song", Artist: "Artist"})
	if res.Status != "fallback" || calls.Load() != 0 || statuses[0].State != "metered-disabled" {
		t.Fatalf("metered did not block spotify: res=%+v statuses=%+v calls=%d", res, statuses, calls.Load())
	}

	// Unmetered expired session degrades gracefully and records non-secret lastError.
	svc.Configure(Config{Priority: []string{"spotify"}})
	res, statuses = svc.Lookup(context.Background(), Query{Title: "Song", Artist: "Artist"})
	if res.Status != "fallback" || len(statuses) != 1 || statuses[0].State != "failed" {
		t.Fatalf("expired session did not fail cleanly: res=%+v statuses=%+v", res, statuses)
	}
	st := p.Status()
	if !st.Connected || st.LastError == "" || strings.Contains(st.LastError, "AQB_expired_cookie") {
		t.Fatalf("unexpected status after expired session: %+v", st)
	}
}
