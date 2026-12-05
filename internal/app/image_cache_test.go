package app

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"ytmusic-desktop/internal/music"
)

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
	raw := server.URL + "/logo.svg"
	for i := 0; i < 2; i++ {
		if i == 1 {
			cache, err = music.NewDiskCache(root, 1<<20)
			if err != nil {
				t.Fatal(err)
			}
		}
		data, mime, err := cacheImageWithPolicy(context.Background(), cache, server.Client(), raw, allowed)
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
	data, mime, err := cacheImageWithPolicy(context.Background(), cache, server.Client(), raw, allowed)
	if err != nil || mime != "image/svg+xml" || !bytes.Equal(data, svg) || calls != 2 {
		t.Fatalf("corrupt cache did not fetch source: %q calls=%d %v", mime, calls, err)
	}
}

func TestImageCacheHostAllowlistAndDistinctSizeKeys(t *testing.T) {
	for _, host := range []string{
		"i.ytimg.com",
		"lh3.googleusercontent.com",
		"yt3.ggpht.com",
		"is1-ssl.mzstatic.com",
		"resources.tidal.com",
		"i.scdn.co",
		"image-cdn-ak.spotifycdn.com",
	} {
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
	lowResURL := "https://lh3.googleusercontent.com/art=w120-h120-l90-rj"
	highResURL := "https://lh3.googleusercontent.com/art=w1200-h1200-l90-rj"
	if e = c.Put(lowResURL, 0, []byte("low")); e != nil {
		t.Fatal(e)
	}
	if e = c.Put(highResURL, 0, []byte("high")); e != nil {
		t.Fatal(e)
	}
	gotLow, ok1 := c.GetAny(lowResURL, 0, -1)
	gotHigh, ok2 := c.GetAny(highResURL, 0, -1)
	if !ok1 || !ok2 || string(gotLow) != "low" || string(gotHigh) != "high" {
		t.Fatalf("distinct size keys collided: low=%q(%v) high=%q(%v)", gotLow, ok1, gotHigh, ok2)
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

func TestNativeSameOriginImageRequests(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	pngData := []byte("\x89PNG\r\n\x1a\nfixture-img-bytes")
	imgURL := "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg"
	if err := b.ImageCache.Put(imgURL, 0, pngData); err != nil {
		t.Fatal(err)
	}

	h := b.Handler(nil)
	imgPath := "/api/image?url=" + url.QueryEscape(imgURL)

	allowedCases := []struct {
		name    string
		path    string
		host    string
		headers map[string]string
		wantCC  string
	}{
		{
			name:    "same-origin sec-fetch-site on /api/image",
			path:    imgPath,
			host:    "wails.localhost",
			headers: map[string]string{"Sec-Fetch-Site": "same-origin"},
			wantCC:  "private, max-age=86400",
		},
		{
			name:    "wails.localhost referer on /api/image",
			path:    imgPath,
			host:    "wails.localhost",
			headers: map[string]string{"Referer": "http://wails.localhost/album/123"},
			wantCC:  "private, max-age=86400",
		},
		{
			name:    "wails custom scheme referer on /api/image",
			path:    imgPath,
			host:    "wails.localhost",
			headers: map[string]string{"Referer": "wails://wails.localhost/"},
			wantCC:  "private, max-age=86400",
		},
		{
			name:    "loopback QA referer on /api/image",
			path:    imgPath,
			host:    "127.0.0.1:34115",
			headers: map[string]string{"Referer": "http://127.0.0.1:34115/"},
			wantCC:  "private, max-age=86400",
		},
		{
			name:    "matching ephemeral loopback host referer on /api/image",
			path:    imgPath,
			host:    "127.0.0.1:45678",
			headers: map[string]string{"Referer": "http://127.0.0.1:45678/app"},
			wantCC:  "private, max-age=86400",
		},
		{
			name:    "desktop header on /api/image",
			path:    imgPath,
			host:    "127.0.0.1:34115",
			headers: map[string]string{"X-YTM-Client": "desktop"},
			wantCC:  "private, max-age=86400",
		},
	}

	for _, tc := range allowedCases {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodGet, tc.path, nil)
			r.Host = tc.host
			for k, v := range tc.headers {
				r.Header.Set(k, v)
			}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
			}
			if !bytes.Equal(w.Body.Bytes(), pngData) {
				t.Fatalf("unexpected image body: %q", w.Body.Bytes())
			}
			if tc.wantCC != "" && w.Header().Get("Cache-Control") != tc.wantCC {
				t.Fatalf("Cache-Control = %q, want %q", w.Header().Get("Cache-Control"), tc.wantCC)
			}
			if got := w.Header().Get("Referrer-Policy"); got != "same-origin" {
				t.Fatalf("Referrer-Policy = %q, want same-origin", got)
			}
		})
	}

	deniedCases := []struct {
		name    string
		path    string
		host    string
		headers map[string]string
		want    int
	}{
		{
			name:    "cross-site sec-fetch-site on /api/image",
			path:    imgPath,
			host:    "127.0.0.1:34115",
			headers: map[string]string{"Sec-Fetch-Site": "cross-site"},
			want:    http.StatusForbidden,
		},
		{
			name:    "cross-site sec-fetch-site overrides referer and client header",
			path:    imgPath,
			host:    "127.0.0.1:34115",
			headers: map[string]string{"Sec-Fetch-Site": "cross-site", "Referer": "http://127.0.0.1:34115/", "X-YTM-Client": "desktop"},
			want:    http.StatusForbidden,
		},
		{
			name:    "sec-fetch-site none rejected",
			path:    imgPath,
			host:    "127.0.0.1:34115",
			headers: map[string]string{"Sec-Fetch-Site": "none"},
			want:    http.StatusForbidden,
		},
		{
			name:    "sec-fetch-site same-site rejected",
			path:    imgPath,
			host:    "127.0.0.1:34115",
			headers: map[string]string{"Sec-Fetch-Site": "same-site"},
			want:    http.StatusForbidden,
		},
		{
			name:    "external referer rejected even with same-origin sec-fetch-site",
			path:    imgPath,
			host:    "127.0.0.1:34115",
			headers: map[string]string{"Sec-Fetch-Site": "same-origin", "Referer": "https://attacker.example/embed"},
			want:    http.StatusForbidden,
		},
		{
			name:    "external origin rejected",
			path:    imgPath,
			host:    "127.0.0.1:34115",
			headers: map[string]string{"Sec-Fetch-Site": "same-origin", "Origin": "https://attacker.example"},
			want:    http.StatusForbidden,
		},
		{
			name:    "other local port referer rejected",
			path:    imgPath,
			host:    "127.0.0.1:34115",
			headers: map[string]string{"Referer": "http://127.0.0.1:9999/"},
			want:    http.StatusForbidden,
		},
		{
			name:    "missing auth headers rejected on /api/image",
			path:    imgPath,
			host:    "127.0.0.1:34115",
			headers: map[string]string{},
			want:    http.StatusForbidden,
		},
		{
			name:    "same-origin image still enforces host allowlist",
			path:    "/api/image?url=" + url.QueryEscape("https://attacker.example/evil.png"),
			host:    "wails.localhost",
			headers: map[string]string{"Sec-Fetch-Site": "same-origin"},
			want:    http.StatusBadRequest,
		},
	}

	for _, tc := range deniedCases {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodGet, tc.path, nil)
			r.Host = tc.host
			for k, v := range tc.headers {
				r.Header.Set(k, v)
			}
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != tc.want {
				t.Fatalf("status = %d, want %d (body=%s)", w.Code, tc.want, w.Body.String())
			}
		})
	}
}
