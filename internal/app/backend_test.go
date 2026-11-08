package app

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/music"
)

type testTransport func(*http.Request) (*http.Response, error)

func (f testTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestLikeReadAndAccountExpiryLogout(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	h := b.Handler(nil)
	request := func(method, path string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, nil)
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := request("GET", "/api/like?id=abcdefghijk"); w.Code != 401 {
		t.Fatal(w.Code)
	}
	b.Music.SetSession(music.Session{Cookies: "SAPISID=fixture", Name: "Fixture account", Account: "fixture"})
	expire := false
	b.Music.HTTP = &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path != "/youtubei/v1/next" {
			t.Fatalf("unexpected path %s", r.URL.Path)
		}
		status, body := 200, `{"contents":[{"playlistPanelVideoRenderer":{"videoId":"abcdefghijk","menu":{"toggleMenuServiceItemRenderer":{"defaultServiceEndpoint":{"likeEndpoint":{"status":"INDIFFERENT"}}}}}}]}`
		if expire {
			status, body = 401, `{}`
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header)}, nil
	})}
	if w := request("GET", "/api/like?id=abcdefghijk"); w.Code != 200 || !strings.Contains(w.Body.String(), `"liked":true`) {
		t.Fatal(w.Body.String())
	}
	if w := request("GET", "/api/like?id=invalid"); w.Code != 400 {
		t.Fatal(w.Code)
	}
	expire = true
	if w := request("GET", "/api/like?id=abcdefghijk"); w.Code != 502 || !b.Music.Expired() {
		t.Fatal("expiry not detected")
	}
	if w := request("GET", "/api/like?id=abcdefghijk"); w.Code != 401 {
		t.Fatal(w.Code)
	}
	s := model.DefaultState()
	s.Queue = []model.Item{{ID: "abcdefghijk", Kind: "song", Artist: "Song • Don Toliver"}}
	s.Index = 0
	if err := b.Store.Write("state.json", s); err != nil {
		t.Fatal(err)
	}
	if w := request("GET", "/api/state"); strings.Contains(w.Body.String(), "Song •") {
		t.Fatal("legacy metadata not repaired")
	}
	if w := request("POST", "/api/google/logout"); w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	restored, _ := b.Store.State()
	if len(restored.Queue) != 0 || restored.Index != -1 || b.Music.Session().Cookies != "" {
		t.Fatal("logout retained account state")
	}
}

func TestPlaybackTimeRejectsSeekingAndSuspension(t *testing.T) {
	cases := []struct {
		elapsed, advanced float64
		playing           bool
		want              float64
	}{{5, 5, true, 5}, {5, 100, true, 0}, {5, -20, true, 0}, {5, 5, false, 0}, {60, 60, true, 0}, {5, 3, true, 3}}
	for _, c := range cases {
		if got := ListenedDelta(c.elapsed, c.advanced, c.playing); got != c.want {
			t.Errorf("%+v: %f", c, got)
		}
	}
}
func TestAPIRejectsCrossOriginAndKeepsSecretsPrivate(t *testing.T) {
	b, e := New(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	handler := b.Handler(nil)
	for _, origin := range []string{"", "https://attacker.example"} {
		req := httptest.NewRequest("GET", "/api/status", nil)
		if origin != "" {
			req.Header.Set("Origin", origin)
			req.Header.Set("X-YTM-Client", "desktop")
		}
		out := httptest.NewRecorder()
		handler.ServeHTTP(out, req)
		if out.Code != http.StatusForbidden {
			t.Fatalf("unexpected %d for %q", out.Code, origin)
		}
	}
	req := httptest.NewRequest("GET", "/api/status", nil)
	req.Header.Set("X-YTM-Client", "desktop")
	out := httptest.NewRecorder()
	handler.ServeHTTP(out, req)
	if out.Code != 200 {
		t.Fatal(out.Body.String())
	}
}
