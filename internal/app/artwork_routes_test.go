package app

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"ytmusic-desktop/internal/artwork"
)

func TestSignatureConfigurationPreservesOmittedKey(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err = b.Store.SaveSecret("artwork-signature", "fixture-key"); err != nil {
		t.Fatal(err)
	}
	b.Features.SignatureBaseURL = "https://old.example"
	h := b.Handler(nil)
	request := func(body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("PUT", "/api/artwork/signature", strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := request(`{"baseUrl":"https://new.example"}`); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var key string
	if err = b.Store.LoadSecret("artwork-signature", &key); err != nil || key != "fixture-key" {
		t.Fatal("editing endpoint erased omitted key", err)
	}
	if b.featureSnapshot().SignatureBaseURL != "https://new.example" {
		t.Fatal("endpoint was not updated")
	}
	if w := request(`{"baseUrl":"https://new.example","apiKey":""}`); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if err = b.Store.LoadSecret("artwork-signature", &key); err != nil || key != "" {
		t.Fatal("explicit empty key did not clear credential", err)
	}
}

func TestDefaultArtworkProvidersAndSpotifyRoutesNeverEchoSecrets(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	h := b.Handler(nil)
	req := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}

	// Default preferences expose Tidal primary + Spotify disabled by default + auto meteredMode.
	w := req("GET", "/api/artwork/preferences", "")
	if w.Code != 200 {
		t.Fatalf("GET preferences failed: %d %s", w.Code, w.Body.String())
	}
	var prefs struct {
		Providers   []string        `json:"providers"`
		Disabled    map[string]bool `json:"disabled"`
		MeteredMode string          `json:"meteredMode"`
		AutoMetered bool            `json:"autoMetered"`
		Spotify     struct {
			Connected bool   `json:"connected"`
			LastError string `json:"lastError"`
		} `json:"spotify"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &prefs); err != nil {
		t.Fatal(err)
	}
	if strings.Join(prefs.Providers, ",") != "tidal,apple,community,spotify" || !prefs.Disabled["spotify"] || prefs.MeteredMode != "auto" || prefs.Spotify.Connected {
		t.Fatalf("unexpected default artwork preferences: %+v", prefs)
	}

	// Initial Spotify status is disconnected.
	w = req("GET", "/api/artwork/spotify", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"connected":false`) {
		t.Fatalf("GET /api/artwork/spotify = %d %s", w.Code, w.Body.String())
	}

	// Reject malformed / header-injecting Spotify cookie.
	if w = req("PUT", "/api/artwork/spotify", `{"spDc":"bad\r\ncookie"}`); w.Code != 400 {
		t.Fatalf("accepted invalid spDc: %d %s", w.Code, w.Body.String())
	}
	if w = req("PUT", "/api/artwork/spotify", `{}`); w.Code != 400 {
		t.Fatalf("accepted empty spotify payload: %d %s", w.Code, w.Body.String())
	}

	// Connect Spotify Canvas securely and verify secret is stored and never echoed.
	secretCookie := "AQB_super_secret_spotify_cookie_value"
	w = req("PUT", "/api/artwork/spotify", `{"spDc":"`+secretCookie+`"}`)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"connected":true`) || strings.Contains(w.Body.String(), secretCookie) {
		t.Fatalf("PUT /api/artwork/spotify = %d %s", w.Code, w.Body.String())
	}
	var stored artwork.SpotifySession
	if err := b.Store.LoadSecret("spotify-canvas", &stored); err != nil || stored.SpDC != secretCookie {
		t.Fatalf("spotify-canvas secret not persisted: %+v %v", stored, err)
	}

	// Status & preferences must not leak secret.
	for _, path := range []string{"/api/artwork/spotify", "/api/artwork/preferences"} {
		w = req("GET", path, "")
		if w.Code != 200 || strings.Contains(w.Body.String(), secretCookie) {
			t.Fatalf("%s leaked secret or failed: %d %s", path, w.Code, w.Body.String())
		}
	}

	// Disconnect wipes stored secret.
	w = req("DELETE", "/api/artwork/spotify", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"connected":false`) {
		t.Fatalf("DELETE /api/artwork/spotify = %d %s", w.Code, w.Body.String())
	}
	if err := b.Store.LoadSecret("spotify-canvas", &stored); err == nil {
		t.Fatalf("spotify secret survived DELETE: %+v", stored)
	}
}

func TestArtworkMeteredModeAndAutoMeteredPolicy(t *testing.T) {
	origDetect := detectAutoMetered
	defer func() { detectAutoMetered = origDetect }()
	detectAutoMetered = func() bool { return true }

	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	var tidalCalls int
	tidalServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tidalCalls++
		_, _ = w.Write([]byte(`{"tracks":{"items":[{"title":"Song","artists":[{"name":"Artist"}],"album":{"title":"Album","videoCover":"11111111-2222-3333-4444-555555555555"}}]}}`))
	}))
	defer tidalServer.Close()
	tidal := artwork.NewTidalCanvas()
	tidal.BaseURL = tidalServer.URL
	tidal.HTTP = tidalServer.Client()
	tidal.AllowLocalHTTP = true
	b.Artwork.Register(tidal)

	h := b.Handler(nil)
	req := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}

	// Enable disableOnMetered with meteredMode="auto" while OS reports autoMetered=true.
	w := req("PUT", "/api/artwork/preferences", `{"providers":["tidal"],"disabled":{},"disableOnMetered":true,"meteredMode":"auto","storefront":"us","genreEnabled":false}`)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"meteredMode":"auto"`) || !strings.Contains(w.Body.String(), `"autoMetered":true`) || !strings.Contains(w.Body.String(), `"effectiveMetered":true`) {
		t.Fatalf("PUT auto meteredMode failed: %d %s", w.Code, w.Body.String())
	}
	w = req("GET", "/api/artwork?title=Song&artist=Artist&album=Album", "")
	if w.Code != 200 || tidalCalls != 0 || !strings.Contains(w.Body.String(), `"metered-disabled"`) || !strings.Contains(w.Body.String(), `"autoMetered":true`) {
		t.Fatalf("auto-metered failed to block lookup: %d calls=%d body=%s", w.Code, tidalCalls, w.Body.String())
	}

	// Override with meteredMode="unmetered" even though OS autoMetered is still true.
	w = req("PUT", "/api/artwork/preferences", `{"providers":["tidal"],"disabled":{},"disableOnMetered":true,"meteredMode":"unmetered","storefront":"us","genreEnabled":false}`)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"effectiveMetered":false`) {
		t.Fatalf("PUT unmetered failed: %d %s", w.Code, w.Body.String())
	}
	w = req("GET", "/api/artwork?title=Song&artist=Artist&album=Album", "")
	if w.Code != 200 || tidalCalls != 1 || !strings.Contains(w.Body.String(), "resources.tidal.com/videos/11111111/2222/3333/4444/555555555555/1280x1280.mp4") {
		t.Fatalf("unmetered override failed to fetch tidal canvas: %d calls=%d body=%s", w.Code, tidalCalls, w.Body.String())
	}

	// Reject invalid meteredMode.
	if w = req("PUT", "/api/artwork/preferences", `{"providers":["tidal"],"disabled":{},"meteredMode":"cellular-only"}`); w.Code != 400 {
		t.Fatalf("accepted invalid meteredMode: %d %s", w.Code, w.Body.String())
	}
}
