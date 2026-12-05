package artwork

import (
	"bytes"
	"context"
	"encoding/base64"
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

func TestSpotifyTOTPSecretExtractionAndCodeGeneration(t *testing.T) {
	script := `var a={secret:'old',version:5};var b={secret:'\x6b\x51\x31',version:61};`
	secrets := extractSpotifyTOTPSecrets(script)
	if len(secrets) != 2 || secrets[0].Version != 61 || len(secrets[0].Codes) != 3 || secrets[0].Codes[0] != 0x6b {
		t.Fatalf("unexpected extracted TOTP secrets: %+v", secrets)
	}
	code := spotifyTOTP(spotifyKnownTOTPSecret.Codes, 1700000000000)
	if len(code) != 6 {
		t.Fatalf("expected 6-digit TOTP code, got %q", code)
	}
	for _, r := range code {
		if r < '0' || r > '9' {
			t.Fatalf("non-digit in TOTP code: %q", code)
		}
	}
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

func TestSpotifyCanvasFullTOTPClientTokenPathfinderAndCanvazFallback(t *testing.T) {
	var pathfinderCanvasFail atomic.Bool
	var clientTokenCalls atomic.Int32
	var pathfinderSearchCalls atomic.Int32
	liveCanvasHash := "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	liveSearchHash := "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	appCfg := base64.StdEncoding.EncodeToString([]byte(`{"clientVersion":"1.2.99.0"}`))

	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/":
			w.Header().Add("Set-Cookie", "sp_t=device-123; Path=/")
			_, _ = w.Write([]byte(`<script id="appServerConfig" type="text/plain">` + appCfg + `</script><script src="` + server.URL + `/cdn/web-player.deadbeef.js"></script>`))
		case "/cdn/web-player.deadbeef.js":
			_, _ = w.Write([]byte(`const s={secret:'liveSecretKey61',version:61};const c=("canvas","query","` + liveCanvasHash + `");const ch={42:"xpui-routes-search",42:"1234abcd"};`))
		case "/cdn/xpui-routes-search.1234abcd.js":
			_, _ = w.Write([]byte(`const q=("searchTracks","query","` + liveSearchHash + `");`))
		case "/api/token":
			if r.Header.Get("Cookie") != "sp_dc=AQB_fixture_cookie_999999" {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			if r.URL.Query().Get("totpVer") != "61" || len(r.URL.Query().Get("totp")) != 6 || r.URL.Query().Get("productType") != "web-player" {
				t.Errorf("bad /api/token TOTP query: %s", r.URL.RawQuery)
			}
			_, _ = w.Write([]byte(`{"accessToken":"fixture_bearer_token","accessTokenExpirationTimestampMs":4102444800000,"isAnonymous":false,"clientId":"cid-1"}`))
		case "/v1/clienttoken":
			clientTokenCalls.Add(1)
			if r.Header.Get("Content-Type") != "application/json" {
				t.Errorf("clienttoken requires bare application/json Content-Type, got %q", r.Header.Get("Content-Type"))
			}
			_, _ = w.Write([]byte(`{"response_type":"RESPONSE_GRANTED_TOKEN_RESPONSE","granted_token":{"token":"ctok-live","expires_after_seconds":3600}}`))
		case "/pathfinder":
			if r.Header.Get("Authorization") != "Bearer fixture_bearer_token" || r.Header.Get("Client-Token") != "ctok-live" {
				t.Errorf("missing auth/client-token headers on pathfinder: auth=%q ct=%q", r.Header.Get("Authorization"), r.Header.Get("Client-Token"))
			}
			var body struct {
				OperationName string `json:"operationName"`
				Extensions    struct {
					PersistedQuery struct {
						Hash string `json:"sha256Hash"`
					} `json:"persistedQuery"`
				} `json:"extensions"`
			}
			_ = json.NewDecoder(r.Body).Decode(&body)
			switch body.OperationName {
			case "searchTracks":
				pathfinderSearchCalls.Add(1)
				if body.Extensions.PersistedQuery.Hash != liveSearchHash {
					t.Errorf("searchTracks hash = %q, want %q", body.Extensions.PersistedQuery.Hash, liveSearchHash)
				}
				_, _ = w.Write([]byte(`{"data":{"searchV2":{"tracksV2":{"items":[{"item":{"data":{"uri":"spotify:track:track123","name":"Midnight City","artists":{"items":[{"profile":{"name":"M83"}}]},"albumOfTrack":{"name":"Hurry Up, We're Dreaming"}}}}]}}}}`))
			case "canvas":
				if body.Extensions.PersistedQuery.Hash != liveCanvasHash {
					t.Errorf("canvas hash = %q, want %q", body.Extensions.PersistedQuery.Hash, liveCanvasHash)
				}
				if pathfinderCanvasFail.Load() {
					http.Error(w, "server error", http.StatusBadGateway)
					return
				}
				_, _ = w.Write([]byte(`{"data":{"trackUnion":{"canvas":{"url":"` + server.URL + `/clip-pathfinder.mp4","type":"VIDEO_LOOPING"}}}}`))
			default:
				http.NotFound(w, r)
			}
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
	p.WebPlayerURL = server.URL + "/"
	p.WebPlayerCDN = server.URL + "/cdn/"
	p.TokenURL = server.URL + "/api/token"
	p.ClientTokenURL = server.URL + "/v1/clienttoken"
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
	if clientTokenCalls.Load() != 1 || pathfinderSearchCalls.Load() != 1 {
		t.Fatalf("expected client token & pathfinder search, got ct=%d search=%d", clientTokenCalls.Load(), pathfinderSearchCalls.Load())
	}
	if st := p.Status(); !st.Connected || st.Expired || st.LastError != "" {
		t.Fatalf("unexpected status after success: %+v", st)
	}

	// Force Pathfinder canvas failure and verify canvaz-cache protobuf fallback works.
	pathfinderCanvasFail.Store(true)
	got, err = p.Lookup(context.Background(), Query{Title: "Midnight City", Artist: "M83"})
	if err != nil || got.MotionURL != server.URL+"/clip-canvaz.cnvs.mp4" {
		t.Fatalf("canvaz protobuf fallback failed: %+v %v", got, err)
	}
}

func TestSpotifyCanvasExpiredSessionReportsNotConnectedAndExpired(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer server.Close()

	p := newSpotifyCanvasWithVault(newMemoryVault())
	p.HTTP = server.Client()
	p.TokenURL = server.URL + "/api/token"
	p.AllowLocalHTTP = true
	if err := p.ConfigureSession("AQB_expired_cookie_123456", "", ""); err != nil {
		t.Fatal(err)
	}

	svc := New([]Provider{p}, Config{Priority: []string{"spotify"}})
	res, statuses := svc.Lookup(context.Background(), Query{Title: "Song", Artist: "Artist"})
	if res.Status != "fallback" || len(statuses) != 1 || statuses[0].State != "failed" {
		t.Fatalf("expired session did not fail cleanly: res=%+v statuses=%+v", res, statuses)
	}
	st := p.Status()
	if st.Connected || !st.Expired || st.LastError == "" || strings.Contains(st.LastError, "AQB_expired_cookie_123456") {
		t.Fatalf("expected Connected=false, Expired=true with non-secret LastError; got %+v", st)
	}
}
