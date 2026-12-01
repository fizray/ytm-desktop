package artwork

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestTidalCanvasTrackLookupMatchingAndAlbumPreference(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.Header.Get("X-Tidal-Token") != tidalEmbedToken {
			t.Errorf("missing embed token header: %q", r.Header.Get("X-Tidal-Token"))
		}
		if r.URL.Query().Get("types") != "TRACKS" || r.URL.Query().Get("countryCode") != "US" {
			t.Errorf("unexpected query params: %s", r.URL.RawQuery)
		}
		_, _ = w.Write([]byte(`{
			"tracks": {
				"items": [
					{
						"title": "Different Song",
						"artists": [{"name": "Beyoncé"}, {"name": "JAY-Z"}],
						"album": {"title": "Wrong Album", "videoCover": "11111111-1111-1111-1111-111111111111"}
					},
					{
						"title": "CRAZY IN LOVE",
						"artists": [{"name": "Beyoncé"}, {"name": "JAY-Z"}],
						"album": {"title": "Single Version", "videoCover": "22222222-2222-2222-2222-222222222222"}
					},
					{
						"title": "Crazy in Love",
						"artists": [{"name": "Beyoncé"}, {"name": "JAY-Z"}],
						"album": {"title": "Dangerously in Love", "videoCover": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"}
					}
				]
			}
		}`))
	}))
	defer server.Close()

	p := NewTidalCanvas()
	p.BaseURL = server.URL
	p.HTTP = server.Client()
	p.AllowLocalHTTP = true

	got, err := p.Lookup(context.Background(), Query{
		Title:  "Crazy in Love",
		Artist: "Beyonce feat. Jay-Z",
		Album:  "Dangerously in Love",
	})
	if err != nil {
		t.Fatalf("tidal track lookup failed: %v", err)
	}
	want := "https://resources.tidal.com/videos/aaaaaaaa/bbbb/cccc/dddd/eeeeeeeeeeee/1280x1280.mp4"
	if got.Provider != "tidal" || got.MotionURL != want || got.MotionStatus != "available" || got.Status != "ok" {
		t.Fatalf("unexpected tidal result: %+v", got)
	}
	if calls.Load() != 1 {
		t.Fatalf("expected 1 HTTP call, got %d", calls.Load())
	}
}

func TestTidalCanvasAlbumLookupAndRejectsWrongAlbum(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("types") != "ALBUMS" {
			t.Errorf("expected ALBUMS search, got %s", r.URL.RawQuery)
		}
		_, _ = w.Write([]byte(`{
			"albums": {
				"items": [
					{"title": "Ctrl", "artists": [{"name": "SZA"}], "videoCover": "11111111-2222-3333-4444-555555555555"},
					{"title": "SOS", "artists": [{"name": "SZA"}], "videoCover": "abcdef01-2345-6789-abcd-ef0123456789"}
				]
			}
		}`))
	}))
	defer server.Close()

	p := NewTidalCanvas()
	p.BaseURL = server.URL
	p.HTTP = server.Client()
	p.AllowLocalHTTP = true

	got, err := p.Lookup(context.Background(), Query{Album: "SOS", Artist: "SZA"})
	if err != nil {
		t.Fatalf("tidal album lookup failed: %v", err)
	}
	want := "https://resources.tidal.com/videos/abcdef01/2345/6789/abcd/ef0123456789/1280x1280.mp4"
	if got.MotionURL != want {
		t.Fatalf("got %q, want %q", got.MotionURL, want)
	}

	if _, err := p.Lookup(context.Background(), Query{Album: "Nonexistent", Artist: "SZA"}); err == nil {
		t.Fatal("accepted mismatched album cover")
	}
}

func TestTidalCoverURLValidation(t *testing.T) {
	if u, ok := tidalCoverURL("a1b2c3d4-e5f6-7890-abcd-ef1234567890"); !ok || u != "https://resources.tidal.com/videos/a1b2c3d4/e5f6/7890/abcd/ef1234567890/1280x1280.mp4" {
		t.Fatalf("valid cover id rejected: %q %v", u, ok)
	}
	for _, bad := range []string{"", "too-short-id", "1-2-3-4-../etc", "1-2-3-4-zzzz", "a-b-c-d-e-f", "1111-2222-3333-4444-5555?x=1"} {
		if u, ok := tidalCoverURL(bad); ok {
			t.Fatalf("malformed cover id %q accepted as %q", bad, u)
		}
	}
}

func TestTidalCanvasRespectsMeteredPolicy(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		_, _ = w.Write([]byte(`{"tracks":{"items":[]}}`))
	}))
	defer server.Close()

	tidal := NewTidalCanvas()
	tidal.BaseURL = server.URL
	tidal.HTTP = server.Client()
	tidal.AllowLocalHTTP = true

	svc := New([]Provider{tidal}, Config{
		Priority:         []string{"tidal"},
		MeteredMode:      "auto",
		AutoMetered:      func() bool { return true },
		DisableOnMetered: true,
	})
	got, statuses := svc.Lookup(context.Background(), Query{Title: "Song", Artist: "Artist"})
	if got.Status != "fallback" || calls.Load() != 0 || len(statuses) != 1 || statuses[0].State != "metered-disabled" {
		t.Fatalf("auto-metered did not block tidal network: res=%+v statuses=%+v calls=%d", got, statuses, calls.Load())
	}
}

func TestLiveCanvasProvidersOptIn(t *testing.T) {
	if os.Getenv("YTM_LIVE_ARTWORK") != "1" {
		t.Skip("set YTM_LIVE_ARTWORK=1 to run live read checks for Tidal/Apple/Community Canvas")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	// 1. Tidal public embed search read check (no account required).
	tidal := NewTidalCanvas()
	tRes, tErr := tidal.Lookup(ctx, Query{Title: "Blinding Lights", Artist: "The Weeknd", Album: "After Hours"})
	t.Logf("Tidal live check: res=%+v err=%v", tRes, tErr)
	if tErr == nil && !strings.HasPrefix(tRes.MotionURL, "https://resources.tidal.com/videos/") {
		t.Fatalf("unexpected tidal live URL: %q", tRes.MotionURL)
	}

	// 2. Apple public artist page read check (no developer token required).
	apple := &AppleMusic{HTTP: &http.Client{Timeout: 8 * time.Second}, BaseURL: "https://api.music.apple.com/v1/catalog", Storefront: "us"}
	aRes, aErr := apple.Lookup(ctx, Query{ArtistOnly: true, Artist: "The Weeknd"})
	t.Logf("Apple public artist live check: res=%+v err=%v", aRes, aErr)
	if aErr == nil && aRes.ArtistArtworkURL == "" {
		t.Fatalf("apple public artist returned ok without artwork: %+v", aRes)
	}

	// 3. Community Canvas manifest read check.
	comm := NewCommunityCanvas()
	entries, cErr := comm.entries(ctx)
	t.Logf("Community live manifest check: entries=%d err=%v", len(entries), cErr)
	if cErr != nil {
		t.Fatalf("community manifest live read failed: %v", cErr)
	}
}
