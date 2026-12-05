package artwork

import (
	"context"
	"encoding/base64"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func makeTestJWT(headerJSON, payloadJSON string) string {
	h := base64.RawURLEncoding.EncodeToString([]byte(headerJSON))
	p := base64.RawURLEncoding.EncodeToString([]byte(payloadJSON))
	return h + "." + p + ".sig1234567890"
}

func TestAppleMusicWebTokenScrapeAndAlbumMotionLookup(t *testing.T) {
	decoyJWT := makeTestJWT(`{"kid":"OtherKid"}`, `{"iss":"OtherIssuer","exp":4102444800}`)
	webPlayerJWT := makeTestJWT(`{"kid":"WebPlayKid"}`, `{"iss":"AMPWebPlay","exp":4102444800}`)
	var tokenScrapes atomic.Int32
	var albumCalls atomic.Int32

	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/us/browse":
			tokenScrapes.Add(1)
			_, _ = w.Write([]byte(`<html><script src="/assets/index~abc123.js"></script></html>`))
		case r.URL.Path == "/assets/index~abc123.js":
			_, _ = w.Write([]byte(`const a="` + decoyJWT + `"; const b="` + webPlayerJWT + `";`))
		case r.URL.Path == "/catalog/us/search":
			if r.Header.Get("Authorization") != "Bearer "+webPlayerJWT {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			if r.Header.Get("Origin") != "https://music.apple.com" {
				t.Errorf("missing Apple Origin header: %q", r.Header.Get("Origin"))
			}
			// Return a compilation first (must be skipped) and a real song without inline video.
			_, _ = w.Write([]byte(`{"results":{"songs":{"data":[
				{"id":"99","type":"songs","attributes":{"name":"Blinding Lights (Apple Music Essentials)","artistName":"The Weeknd","albumName":"The Weeknd Essentials","editorialVideo":{"motionDetailSquare":{"video":"https://mvod.itunes.apple.com/wrong.m3u8"}}}},
				{"id":"1","type":"songs","attributes":{"name":"Blinding Lights","artistName":"The Weeknd","albumName":"After Hours","releaseDate":"2020-03-20","url":"https://music.apple.com/us/album/after-hours/1499378108?i=1","genreNames":["Pop"],"artwork":{"url":"https://is1-ssl.mzstatic.com/image/thumb/abc/{w}x{h}bb.jpg","width":3000,"height":3000,"bgColor":"101010","textColor1":"ffffff"}},"relationships":{"albums":{"data":[{"id":"1499378108"}]}}}
			]}}}`))
		case r.URL.Path == "/catalog/us/albums/1499378108":
			albumCalls.Add(1)
			_, _ = w.Write([]byte(`{"data":[{"id":"1499378108","type":"albums","attributes":{"name":"After Hours","artistName":"The Weeknd","releaseDate":"2020-03-20","genreNames":["Pop"],"artwork":{"url":"https://is1-ssl.mzstatic.com/image/thumb/alb/{w}x{h}bb.jpg","width":3000,"height":3000,"bgColor":"111111","textColor1":"eeeeee"},"editorialVideo":{"motionDetailSquare":{"video":"https://mvod.itunes.apple.com/square.m3u8"},"motionDetailTall":{"video":"https://mvod.itunes.apple.com/tall.m3u8"}}}}]}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	p := NewAppleMusic()
	p.HTTP = server.Client()
	p.BaseURL = server.URL + "/catalog"
	p.WebBaseURL = server.URL
	p.WebPlayerURL = server.URL + "/us/browse"
	p.AllowLocalHTTP = true

	got, err := p.Lookup(context.Background(), Query{
		Title:  "Blinding Lights (Official Audio)",
		Artist: "The Weeknd",
		Album:  "After Hours",
	})
	if err != nil {
		t.Fatalf("AppleMusic lookup failed: %v", err)
	}
	if got.Status != "ok" || got.MotionStatus != "available" {
		t.Fatalf("unexpected status: %+v", got)
	}
	if got.MotionURL != "https://mvod.itunes.apple.com/square.m3u8" || got.MotionFallbackURL != "https://mvod.itunes.apple.com/tall.m3u8" {
		t.Fatalf("unexpected motion URLs: %+v", got)
	}
	if !strings.Contains(got.AlbumArtworkURL, "1200x1200") || got.Year != 2020 || got.Colors["background"] != "#111111" {
		t.Fatalf("unexpected artwork metadata: %+v", got)
	}
	if tokenScrapes.Load() != 1 || albumCalls.Load() != 1 {
		t.Fatalf("expected 1 scrape and 1 album fetch, got scrapes=%d albums=%d", tokenScrapes.Load(), albumCalls.Load())
	}
}

func TestAppleMusicRetriesOn401ByRescrapingToken(t *testing.T) {
	staleJWT := makeTestJWT(`{"kid":"WebPlayKid"}`, `{"iss":"AMPWebPlay","exp":4102444800,"v":1}`)
	freshJWT := makeTestJWT(`{"kid":"WebPlayKid"}`, `{"iss":"AMPWebPlay","exp":4102444800,"v":2}`)
	var scrapeCount atomic.Int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/us/browse":
			n := scrapeCount.Add(1)
			if n == 1 {
				_, _ = w.Write([]byte(`<script src="/assets/index~1.js"></script>`))
			} else {
				_, _ = w.Write([]byte(`<script src="/assets/index~2.js"></script>`))
			}
		case "/assets/index~1.js":
			_, _ = w.Write([]byte(`"` + staleJWT + `"`))
		case "/assets/index~2.js":
			_, _ = w.Write([]byte(`"` + staleJWT + `" "` + freshJWT + `"`))
		case "/catalog/us/search":
			if r.Header.Get("Authorization") != "Bearer "+freshJWT {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			_, _ = w.Write([]byte(`{"results":{"songs":{"data":[{"id":"1","type":"songs","attributes":{"name":"Song","artistName":"Artist","albumName":"Album","editorialVideo":{"motionSquareVideo1x1":{"video":"https://mvod.itunes.apple.com/ok.m3u8"}}}}]}}}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	p := NewAppleMusic()
	p.HTTP = server.Client()
	p.BaseURL = server.URL + "/catalog"
	p.WebBaseURL = server.URL
	p.WebPlayerURL = server.URL + "/us/browse"
	p.AllowLocalHTTP = true

	got, err := p.Lookup(context.Background(), Query{Title: "Song", Artist: "Artist", Album: "Album"})
	if err != nil || got.MotionURL != "https://mvod.itunes.apple.com/ok.m3u8" {
		t.Fatalf("expected 401 retry to succeed with fresh token, got %+v err=%v", got, err)
	}
	if scrapeCount.Load() != 2 {
		t.Fatalf("expected 2 scrapes on 401 retry, got %d", scrapeCount.Load())
	}
}

func TestAppleArtistUsesPublicPageWithoutDeveloperToken(t *testing.T) {
	apple := NewAppleMusic()
	apple.HTTP = &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		var body string
		switch r.URL.Host {
		case "itunes.apple.com":
			body = `{"results":[{"artistName":"Artist","artistLinkUrl":"https://music.apple.com/us/artist/artist/123"}]}`
		case "music.apple.com":
			body = `<script type="application/json" id="serialized-server-data">[{"data":{"sections":[{"items":[{"artistLogo":{"dictionary":{"url":"https://is1-ssl.mzstatic.com/image/thumb/logo/{w}x{h}{c}.{f}","width":2000,"height":500}},"artwork":{"dictionary":{"url":"https://is1-ssl.mzstatic.com/image/thumb/hero/{w}x{h}{c}.{f}","width":2400,"height":1200,"bgColor":"aabbcc","textColor1":"ffffff"}},"videoArtwork":{"dictionary":{"motionArtistSquare1x1":{"video":"https://video.apple.com/clip.m3u8"}}},"keyColor":"112233"}]}]}}]</script>`
		default:
			t.Errorf("unexpected host %s", r.URL.Host)
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
	})}
	got, err := apple.Lookup(context.Background(), Query{ArtistOnly: true, Artist: "Artist"})
	if err != nil || got.ArtistArtworkURL != "https://is1-ssl.mzstatic.com/image/thumb/hero/1200x600bb.jpg" || got.ArtistLogoURL != "https://is1-ssl.mzstatic.com/image/thumb/logo/1000x250bb.png" || got.MotionURL != "https://video.apple.com/clip.m3u8" || got.MotionStatus != "available" || got.Colors["key"] != "#112233" {
		t.Fatalf("public Apple artist page lookup: %+v %v", got, err)
	}
}

func TestAppleArtistPageDoesNotRequestBeyondOriginalImageDimensions(t *testing.T) {
	body := []byte(`<script id="serialized-server-data">[{"artistLogo":null,"artwork":{"dictionary":{"url":"https://is1-ssl.mzstatic.com/image/thumb/hero/{w}x{h}{c}.{f}","width":1050,"height":1050,"bgColor":"aabbcc"}}}]</script>`)
	got, err := parsePublicArtistPage(body)
	if err != nil || got.hero != "https://is1-ssl.mzstatic.com/image/thumb/hero/1050x1050bb.jpg" {
		t.Fatalf("source dimension cap failed: %+v %v", got, err)
	}
}

type stubProvider struct {
	id  string
	res Result
	err error
}

func (s stubProvider) ID() string { return s.id }
func (s stubProvider) Lookup(context.Context, Query) (Result, error) {
	return s.res, s.err
}

func TestServicePreservesPreviewCoverWhenThumbnailPresent(t *testing.T) {
	stub := stubProvider{
		id: "apple-music",
		res: Result{
			Provider:        "apple-music",
			AlbumArtworkURL: "https://is1-ssl.mzstatic.com/image/thumb/other/1200x1200bb.jpg",
			MotionURL:       "https://mvod.itunes.apple.com/clip.m3u8",
			MotionStatus:    "available",
			Year:            2024,
			Genres:          []string{"Pop"},
			Status:          "ok",
		},
	}
	svc := New([]Provider{stub}, Config{Priority: []string{"apple"}})

	// When YouTube Music already supplied a preview thumbnail, do not override it
	// with a third-party static cover, while keeping motion & metadata intact.
	withPreview, _ := svc.Lookup(context.Background(), Query{
		ID:        "abc12345678",
		Title:     "Song",
		Artist:    "Artist",
		Thumbnail: "https://lh3.googleusercontent.com/cover=w120-h120-l90-rj",
	})
	if withPreview.AlbumArtworkURL != "" {
		t.Fatalf("expected preview cover to be preserved (empty AlbumArtworkURL), got %q", withPreview.AlbumArtworkURL)
	}
	if withPreview.MotionURL != "https://mvod.itunes.apple.com/clip.m3u8" || withPreview.Year != 2024 {
		t.Fatalf("lost motion/metadata while preserving preview cover: %+v", withPreview)
	}

	// When no preview thumbnail is present, allow high-res external cover.
	withoutPreview, _ := svc.Lookup(context.Background(), Query{
		ID:     "abc12345678",
		Title:  "Song",
		Artist: "Artist",
	})
	if withoutPreview.AlbumArtworkURL != "https://is1-ssl.mzstatic.com/image/thumb/other/1200x1200bb.jpg" {
		t.Fatalf("expected external cover when preview thumbnail is empty, got %+v", withoutPreview)
	}
}

type flakyProvider struct {
	id    string
	calls atomic.Int32
	res   Result
}

func (f *flakyProvider) ID() string { return f.id }
func (f *flakyProvider) Lookup(context.Context, Query) (Result, error) {
	if f.calls.Add(1) == 1 {
		return Result{}, errors.New("cold timeout")
	}
	return f.res, nil
}

func TestServiceDoesNotCacheMotionlessResultAfterTransientProviderFailure(t *testing.T) {
	apple := &flakyProvider{
		id: "apple-music",
		res: Result{
			Provider:     "apple-music",
			MotionURL:    "https://mvod.itunes.apple.com/recovered.m3u8",
			MotionStatus: "available",
			Status:       "ok",
		},
	}
	tidal := stubProvider{
		id: "tidal",
		res: Result{
			Provider: "tidal",
			Year:     2024,
			Status:   "ok",
		},
	}
	svc := New([]Provider{apple, tidal}, Config{Priority: []string{"apple", "tidal"}})
	q := Query{ID: "track-1", Title: "Go Crazy", Artist: "Chris Brown", Album: "Slime & B"}

	first, _ := svc.Lookup(context.Background(), q)
	if first.MotionURL != "" || first.Year != 2024 {
		t.Fatalf("expected first lookup to return motionless fallback metadata, got %+v", first)
	}

	second, _ := svc.Lookup(context.Background(), q)
	if second.MotionURL != "https://mvod.itunes.apple.com/recovered.m3u8" {
		t.Fatalf("expected second lookup to retry failed provider instead of serving cached motionless result, got %+v", second)
	}
	if apple.calls.Load() != 2 {
		t.Fatalf("expected apple provider to be called twice, got %d", apple.calls.Load())
	}
}

func TestAppleMusicCancelledTokenScrapeDoesNotTriggerBackoff(t *testing.T) {
	jwt := makeTestJWT(`{"kid":"WebPlayKid"}`, `{"iss":"AMPWebPlay","exp":4102444800}`)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/us/browse":
			_, _ = w.Write([]byte(`<script src="/assets/index~ok.js"></script>`))
		case "/assets/index~ok.js":
			_, _ = w.Write([]byte(`"` + jwt + `"`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	p := NewAppleMusic()
	p.HTTP = server.Client()
	p.BaseURL = server.URL + "/catalog"
	p.WebBaseURL = server.URL
	p.WebPlayerURL = server.URL + "/us/browse"
	p.AllowLocalHTTP = true

	cancelledCtx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := p.webToken(cancelledCtx); err == nil {
		t.Fatal("expected canceled context to fail")
	}

	got, err := p.webToken(context.Background())
	if err != nil || got != jwt {
		t.Fatalf("expected subsequent webToken after canceled scrape to succeed without backoff, got %q err=%v", got, err)
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
