package app

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"ytmusic-desktop/internal/artwork"
)

func TestDefaultArtworkProvidersRemovedRoutesAndSpotifyVerification(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	spServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/token" {
			http.NotFound(w, r)
			return
		}
		if r.Header.Get("Cookie") == "sp_dc=AQB_super_secret_spotify_cookie_value" {
			_, _ = w.Write([]byte(`{"accessToken":"live_tok","accessTokenExpirationTimestampMs":4102444800000,"isAnonymous":false,"clientId":"cid-1"}`))
			return
		}
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer spServer.Close()

	sp := b.SpotifyCanvas()
	sp.HTTP = spServer.Client()
	sp.TokenURL = spServer.URL + "/api/token"
	sp.AllowLocalHTTP = true

	h := b.Handler(nil)
	req := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}

	// Default preferences expose Apple Music, Tidal, and optional Spotify (no iTunes/Community/Signature/Metered).
	w := req("GET", "/api/artwork/preferences", "")
	if w.Code != 200 {
		t.Fatalf("GET preferences failed: %d %s", w.Code, w.Body.String())
	}
	if strings.Contains(w.Body.String(), "signature") || strings.Contains(w.Body.String(), "metered") || strings.Contains(w.Body.String(), "itunes") || strings.Contains(w.Body.String(), "community") {
		t.Fatalf("removed fields leaked in artwork preferences: %s", w.Body.String())
	}
	var prefs struct {
		Providers []string        `json:"providers"`
		Disabled  map[string]bool `json:"disabled"`
		Spotify   struct {
			Connected bool   `json:"connected"`
			Expired   bool   `json:"expired"`
			LastError string `json:"lastError"`
		} `json:"spotify"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &prefs); err != nil {
		t.Fatal(err)
	}
	if strings.Join(prefs.Providers, ",") != "apple,tidal,spotify" || !prefs.Disabled["spotify"] || prefs.Spotify.Connected {
		t.Fatalf("unexpected default artwork preferences: %+v", prefs)
	}

	// Removed routes for Signature policy and Apple Music developer token must not exist.
	for _, tc := range []struct{ method, path string }{
		{"PUT", "/api/artwork/signature"},
		{"DELETE", "/api/artwork/signature"},
		{"GET", "/api/artwork/signature/image"},
		{"PUT", "/api/artwork/apple-music"},
		{"DELETE", "/api/artwork/apple-music"},
	} {
		w = req(tc.method, tc.path, `{}`)
		if w.Code != http.StatusNotFound && w.Code != http.StatusMethodNotAllowed {
			t.Fatalf("removed route %s %s still returned %d: %s", tc.method, tc.path, w.Code, w.Body.String())
		}
	}

	// Reject removed provider IDs on PUT /api/artwork/preferences.
	if w = req("PUT", "/api/artwork/preferences", `{"providers":["itunes","community"],"disabled":{},"storefront":"us"}`); w.Code != 400 {
		t.Fatalf("accepted removed providers: %d %s", w.Code, w.Body.String())
	}

	// Initial Spotify status is disconnected.
	w = req("GET", "/api/artwork/spotify", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"connected":false`) {
		t.Fatalf("GET /api/artwork/spotify = %d %s", w.Code, w.Body.String())
	}

	// Reject malformed or expired Spotify cookie without saving it as connected.
	if w = req("PUT", "/api/artwork/spotify", `{"spDc":"bad\r\ncookie"}`); w.Code != 400 {
		t.Fatalf("accepted invalid spDc: %d %s", w.Code, w.Body.String())
	}
	if w = req("PUT", "/api/artwork/spotify", `{}`); w.Code != 400 {
		t.Fatalf("accepted empty spotify payload: %d %s", w.Code, w.Body.String())
	}
	if w = req("PUT", "/api/artwork/spotify", `{"spDc":"AQB_expired_invalid_cookie_1234"}`); w.Code != 400 {
		t.Fatalf("accepted expired spotify cookie: %d %s", w.Code, w.Body.String())
	}
	if sp.Connected() {
		t.Fatal("expired cookie left SpotifyCanvas connected")
	}

	// Connect valid Spotify Canvas session, verify secret persistence, auto-enable, and no secret echo.
	secretCookie := "AQB_super_secret_spotify_cookie_value"
	w = req("PUT", "/api/artwork/spotify", `{"spDc":"`+secretCookie+`"}`)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"connected":true`) || strings.Contains(w.Body.String(), secretCookie) {
		t.Fatalf("PUT /api/artwork/spotify = %d %s", w.Code, w.Body.String())
	}
	var stored artwork.SpotifySession
	if err := b.Store.LoadSecret("spotify-canvas", &stored); err != nil || stored.SpDC != secretCookie {
		t.Fatalf("spotify-canvas secret not persisted: %+v %v", stored, err)
	}
	if b.featureSnapshot().ArtworkDisabled["spotify"] {
		t.Fatal("connecting Spotify Canvas did not auto-enable spotify provider")
	}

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

func TestArtworkRouteUpgradesFallbackThumbnailAndSanitizesLegacyConfig(t *testing.T) {
	dir := t.TempDir()
	b, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	// Persist legacy features.json with removed providers and verify startup sanitizes cleanly.
	legacy := map[string]any{
		"version":                 1,
		"hiddenShelves":           []string{},
		"theme":                   "system",
		"font":                    "system",
		"playerMode":              "full",
		"language":                "id",
		"audioCacheBytes":         512 << 20,
		"imageCacheBytes":         128 << 20,
		"discordActivity":         "track",
		"lyricsProviders":         []string{"lrclib", "youtube-music"},
		"lyricsDisabled":          map[string]bool{},
		"artworkProviders":        []string{"tidal", "apple", "itunes", "community", "spotify"},
		"artworkDisabled":         map[string]bool{"community": true, "spotify": true},
		"appleMusicStorefront":    "us",
		"signatureBaseUrl":        "https://legacy.example",
		"artworkDisableOnMetered": true,
	}
	if err := b.Store.Write("features.json", legacy); err != nil {
		t.Fatal(err)
	}
	reloaded, err := New(dir)
	if err != nil {
		t.Fatalf("legacy features.json failed to load: %v", err)
	}
	if got := strings.Join(reloaded.Features.ArtworkProviders, ","); got != "tidal,apple,spotify" {
		t.Fatalf("legacy providers not sanitized: %q", got)
	}

	// Disable all external providers to verify fallbackThumbnail upscaling directly.
	reloaded.Artwork.Configure(artwork.Config{Priority: []string{}})
	h := reloaded.Handler(nil)
	thumb := "https://lh3.googleusercontent.com/abc=w120-h120-l90-rj"
	r := httptest.NewRequest("GET", "/api/artwork?id=vid123&title=Song&artist=Artist&thumbnail="+url.QueryEscape(thumb), nil)
	r.Header.Set("X-YTM-Client", "desktop")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 200 {
		t.Fatalf("GET /api/artwork = %d %s", w.Code, w.Body.String())
	}
	if !strings.Contains(w.Body.String(), "=w1200-h1200-l90-rj") {
		t.Fatalf("expected upgraded 1200x1200 fallbackThumbnail, got %s", w.Body.String())
	}
}
