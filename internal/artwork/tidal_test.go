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
		Title:  "Crazy in Love (Official Video)",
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

func TestTidalCanvasRetriesWithoutAlbumWhenAlbumQueryMisses(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if strings.Contains(r.URL.Query().Get("query"), "Deluxe") {
			_, _ = w.Write([]byte(`{"tracks":{"items":[]}}`))
			return
		}
		_, _ = w.Write([]byte(`{"tracks":{"items":[{"title":"Blinding Lights","artists":[{"name":"The Weeknd"}],"album":{"title":"After Hours","videoCover":"11111111-2222-3333-4444-555555555555"}}]}}`))
	}))
	defer server.Close()

	p := NewTidalCanvas()
	p.BaseURL = server.URL
	p.HTTP = server.Client()
	p.AllowLocalHTTP = true

	got, err := p.Lookup(context.Background(), Query{
		Title:  "Blinding Lights",
		Artist: "The Weeknd",
		Album:  "After Hours (Deluxe)",
	})
	if err != nil || !strings.Contains(got.MotionURL, "11111111/2222/3333/4444/555555555555/1280x1280.mp4") {
		t.Fatalf("tidal retry without album failed: %+v %v", got, err)
	}
	if calls.Load() != 2 {
		t.Fatalf("expected 2 calls (with album then fallback), got %d", calls.Load())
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

func TestLiveCanvasProvidersOptIn(t *testing.T) {
	if os.Getenv("YTM_LIVE_ARTWORK") != "1" {
		t.Skip("set YTM_LIVE_ARTWORK=1 to run live read checks for Apple Music / Tidal / Spotify web bundle")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	// 1. Apple Music anonymous web player token + song motion artwork check.
	apple := NewAppleMusic()
	aSong, aSongErr := apple.Lookup(ctx, Query{Title: "Blinding Lights", Artist: "The Weeknd", Album: "After Hours"})
	t.Logf("Apple Music song live check: res=%+v err=%v", aSong, aSongErr)
	if aSongErr != nil {
		t.Fatalf("Apple Music live song lookup failed: %v", aSongErr)
	}

	// 2. Apple public artist page check.
	aArtist, aArtistErr := apple.Lookup(ctx, Query{ArtistOnly: true, Artist: "The Weeknd"})
	t.Logf("Apple Music artist live check: res=%+v err=%v", aArtist, aArtistErr)
	if aArtistErr == nil && aArtist.ArtistArtworkURL == "" {
		t.Fatalf("apple public artist returned ok without artwork: %+v", aArtist)
	}

	// 3. Tidal public embed search check.
	tidal := NewTidalCanvas()
	tRes, tErr := tidal.Lookup(ctx, Query{Title: "Blinding Lights", Artist: "The Weeknd", Album: "After Hours"})
	t.Logf("Tidal live check: res=%+v err=%v", tRes, tErr)
	if tErr == nil && !strings.HasPrefix(tRes.MotionURL, "https://resources.tidal.com/videos/") {
		t.Fatalf("unexpected tidal live URL: %q", tRes.MotionURL)
	}

	// 4. Spotify web player bundle read check (no cookie needed).
	sp := NewSpotifyCanvas(nil)
	wp := sp.getWebPlayer(ctx, true)
	t.Logf("Spotify web player scrape: version=%s secretVer=%d complete=%v canvasHash=%s searchHash=%s",
		wp.ClientVersion, wp.Secret.Version, wp.Complete, wp.CanvasHash, wp.SearchTracksHash)
}
