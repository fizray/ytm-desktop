package artwork

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"ytmusic-desktop/internal/store"
)

func TestAppleMusicCatalogMatchingAndHQArtworkTemplate(t *testing.T) {
	s, e := store.New(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	p := NewAppleMusic(s)
	p.BaseURL = ""
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer fixture-token" || r.URL.Path != "/us/search" {
			t.Errorf("bad Apple request: %s", r.URL)
		}
		_, _ = w.Write([]byte(`{"results":{"songs":{"data":[{"id":"1","type":"songs","attributes":{"name":"Song","artistName":"Artist","albumName":"Album","durationInMillis":180000,"releaseDate":"2020-01-02","url":"https://music.apple.com/us/album/a/1","genreNames":["Pop"],"artwork":{"url":"https://is1-ssl.mzstatic.com/image/thumb/abc/{w}x{h}bb.jpg","width":3000,"height":3000,"bgColor":"ffffff","textColor1":"000000"}}}]},"albums":{"data":[]},"artists":{"data":[]}}}`))
	}))
	defer server.Close()
	p.BaseURL = server.URL
	if e = p.ConfigureToken("fixture-token"); e != nil {
		t.Fatal(e)
	}
	v, e := p.Lookup(context.Background(), Query{Title: "Song", Artist: "Artist", Album: "Album", DurationSeconds: 180})
	if e != nil || v.Status != "ok" || !strings.Contains(v.AlbumArtworkURL, "1200x1200") || v.Year != 2020 || v.Colors["background"] != "#ffffff" {
		t.Fatalf("Apple catalog lookup: %+v %v", v, e)
	}
}

func TestAppleArtistUsesPublicPageWithoutDeveloperToken(t *testing.T) {
	p, e := store.New(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	apple := NewAppleMusic(p)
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

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestITunesExactRecordingMatchAndNoHighResRewrite(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"results":[{"trackName":"Song","artistName":"Artist","collectionName":"Album","artworkUrl100":"http://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg","releaseDate":"2019-03-02","primaryGenreName":"Rock","trackTimeMillis":180000}]}`))
	}))
	defer server.Close()
	v, e := (ITunes{BaseURL: server.URL}).Lookup(context.Background(), Query{Title: "Song", Artist: "Artist", Album: "Album", DurationSeconds: 180})
	if e != nil || v.Provider != "itunes" || v.Year != 2019 || !strings.Contains(v.AlbumArtworkURL, "https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg") {
		t.Fatalf("iTunes match failed or rewrote image path: %+v %v", v, e)
	}
}
func TestSignatureClientUsesConfiguredServiceAndSameHostImage(t *testing.T) {
	var server *httptest.Server
	server = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/signature" || r.URL.Query().Get("artist") != "Artist" || r.Header.Get("Authorization") != "Bearer token" {
			t.Errorf("unexpected signature request")
		}
		_, _ = w.Write([]byte(`{"signatureUrl":"` + server.URL + `/logo.png"}`))
	}))
	defer server.Close()
	client := SignatureClient{HTTP: server.Client()}
	got, e := client.Lookup(context.Background(), server.URL, "Artist", "token")
	if e != nil || got != server.URL+"/logo.png" {
		t.Fatalf("signature lookup: %q %v", got, e)
	}
}
