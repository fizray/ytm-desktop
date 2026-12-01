package app

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"ytmusic-desktop/internal/artwork"
	"ytmusic-desktop/internal/music"
)

func TestMeteredArtworkBlocksSignatureNetworkButAllowsCachedImage(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	calls := 0
	var server *httptest.Server
	server = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path == "/signature" {
			_, _ = w.Write([]byte(`{"signatureUrl":"` + server.URL + `/logo.png"}`))
			return
		}
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write([]byte("\x89PNG\r\n\x1a\nfixture"))
	}))
	defer server.Close()
	b.Signature.HTTP = server.Client()
	b.Features.SignatureBaseURL = server.URL
	b.Features.ArtworkMetered = true
	b.Features.ArtworkDisableOnMetered = true
	b.Artwork.Configure(artwork.Config{Metered: true, DisableOnMetered: true})
	h := b.Handler(nil)
	request := func(path string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", path, nil)
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := request("/api/artwork?artist=Fixture"); w.Code != 200 || !strings.Contains(w.Body.String(), "metered-disabled") || calls != 0 {
		t.Fatalf("metered lookup reached signature service: %d calls=%d %s", w.Code, calls, w.Body.String())
	}
	path := "/api/artwork/signature/image?url=" + url.QueryEscape(server.URL+"/logo.png")
	if w := request(path); w.Code != 403 || calls != 0 {
		t.Fatalf("metered image miss reached network: %d calls=%d", w.Code, calls)
	}
	if err = b.ImageCache.Put(server.URL+"/logo.png", 0, []byte("\x89PNG\r\n\x1a\nfixture")); err != nil {
		t.Fatal(err)
	}
	if w := request(path); w.Code != 200 || calls != 0 {
		t.Fatalf("cached image unavailable: %d calls=%d", w.Code, calls)
	}
}

func TestSVGImageMIMEAndCorruptCacheFallback(t *testing.T) {
	root := t.TempDir()
	cache, err := music.NewDiskCache(root, 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	svg := []byte(`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>`)
	calls := 0
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Header().Set("Content-Type", "image/svg+xml")
		_, _ = w.Write(svg)
	}))
	defer server.Close()
	base, _ := url.Parse(server.URL)
	allowed := func(u *url.URL) bool { return u.Scheme == "https" && u.Host == base.Host }
	raw := server.URL + "/signature.svg"
	for i := 0; i < 2; i++ {
		if i == 1 {
			cache, err = music.NewDiskCache(root, 1<<20)
			if err != nil {
				t.Fatal(err)
			}
		}
		data, mime, err := cacheImageWithPolicy(context.Background(), cache, server.Client(), raw, allowed, true)
		if err != nil || mime != "image/svg+xml" || !bytes.Equal(data, svg) {
			t.Fatalf("SVG fetch/cache changed type or body: %q %v", mime, err)
		}
	}
	if calls != 1 {
		t.Fatalf("reopened SVG cache missed: %d", calls)
	}
	if err = cache.Put(raw, 0, []byte("corrupt image cache")); err != nil {
		t.Fatal(err)
	}
	data, mime, err := cacheImageWithPolicy(context.Background(), cache, server.Client(), raw, allowed, true)
	if err != nil || mime != "image/svg+xml" || !bytes.Equal(data, svg) || calls != 2 {
		t.Fatalf("corrupt cache did not fetch source: %q calls=%d %v", mime, calls, err)
	}
}

func TestSignatureImageProxyUsesConfiguredOriginAndCaches(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	data := []byte("\x89PNG\r\n\x1a\nfixture")
	calls := 0
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path == "/redirect" {
			http.Redirect(w, r, "https://attacker.invalid/image.png", 302)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(data)
	}))
	defer server.Close()
	b.Features.SignatureBaseURL = server.URL
	b.Signature.HTTP = server.Client()
	h := b.Handler(nil)
	request := func(raw string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("GET", "/api/artwork/signature/image?url="+url.QueryEscape(raw), nil)
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	for i := 0; i < 2; i++ {
		w := request(server.URL + "/logo.png")
		if w.Code != 200 || !bytes.Equal(w.Body.Bytes(), data) {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	if calls != 1 {
		t.Fatalf("image cache not reused: %d", calls)
	}
	if w := request("https://attacker.invalid/image.png"); w.Code != 400 {
		t.Fatal("accepted unrelated origin")
	}
	if w := request(server.URL + "/redirect"); w.Code != 400 {
		t.Fatal("redirect escaped configured origin")
	}
	b.Features.SignatureBaseURL = ""
	if w := request(server.URL + "/logo.png"); w.Code != 503 {
		t.Fatal("disconnected service retained access to cached image")
	}
}

func TestImageCacheHostAllowlistAndDiskReuse(t *testing.T) {
	for _, host := range []string{"i.ytimg.com", "lh3.googleusercontent.com", "yt3.ggpht.com", "is1-ssl.mzstatic.com"} {
		if !imageHostAllowed(host) {
			t.Fatalf("denied %s", host)
		}
	}
	for _, host := range []string{"evilgoogleusercontent.com", "googleusercontent.com.evil.test", "is1-mzstatic.com.evil.test", "localhost"} {
		if imageHostAllowed(host) {
			t.Fatalf("allowed %s", host)
		}
	}
	c, e := music.NewDiskCache(t.TempDir(), 1<<20)
	if e != nil {
		t.Fatal(e)
	}
	data := []byte("image bytes")
	if e = c.Put("https://i.ytimg.com/a", 0, data); e != nil {
		t.Fatal(e)
	}
	got, ok := c.GetAny("https://i.ytimg.com/a", 0, -1)
	if !ok || string(got) != string(data) {
		t.Fatal("disk image cache miss")
	}
}

func TestImageRedirectRechecksAllowlist(t *testing.T) {
	check := imageClient().CheckRedirect
	bad, _ := url.Parse("https://attacker.example/img")
	if e := check(&http.Request{URL: bad}, []*http.Request{{}}); e == nil {
		t.Fatal("redirect escaped host allowlist")
	}
	good, _ := url.Parse("https://i.ytimg.com/img")
	if e := check(&http.Request{URL: good}, []*http.Request{{}}); e != nil {
		t.Fatalf("allowed image redirect rejected: %v", e)
	}
	apple, _ := url.Parse("https://is1-ssl.mzstatic.com/image/thumb/a.jpg")
	if e := check(&http.Request{URL: apple}, []*http.Request{{}}); e != nil {
		t.Fatalf("Apple artwork redirect rejected: %v", e)
	}
}
