package app

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/music"
)

type pinsTransport func(*http.Request) (*http.Response, error)

func (f pinsTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestListenAgainPinsRequiresAccountAndUsesHomeContinuation(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	h := b.Handler(nil)
	calls := 0
	fail := false
	b.Music.HTTP = &http.Client{Transport: pinsTransport(func(req *http.Request) (*http.Response, error) {
		calls++
		var payload map[string]any
		_ = json.NewDecoder(req.Body).Decode(&payload)
		if payload["browseId"] != "FEmusic_home" && payload["continuation"] != "next-token" {
			t.Errorf("wrong browse payload: %+v", payload)
		}
		status := 200
		body := `{"contents":[{"musicCarouselShelfRenderer":{"contents":[{"musicTwoRowItemRenderer":{"title":{"simpleText":"Pinned song"},"navigationEndpoint":{"watchEndpoint":{"videoId":"pinnedone01"}},"menu":{"menuRenderer":{"items":[{"toggleMenuServiceItemRenderer":{"defaultIcon":{"iconType":"KEEP"},"isToggled":true}}]}}}}]}}],"continuations":[{"nextContinuationData":{"continuation":"next-token"}}]}`
		if fail {
			status = 503
			body = `{"error":"fixture unavailable"}`
		}
		return &http.Response{StatusCode: status, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(body)), Request: req}, nil
	})}
	request := func(path string) *httptest.ResponseRecorder {
		req := httptest.NewRequest("GET", path, nil)
		req.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		return w
	}
	if w := request("/api/listen-again/pins"); w.Code != 401 || calls != 0 {
		t.Fatalf("unauthenticated read: status=%d calls=%d", w.Code, calls)
	}
	b.Music.SetSession(music.Session{Cookies: "SAPISID=fixture"})
	w := request("/api/listen-again/pins")
	var result struct {
		Known        bool         `json:"known"`
		Items        []model.Item `json:"items"`
		Continuation string       `json:"continuation"`
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil || !result.Known || len(result.Items) != 1 || result.Items[0].ID != "pinnedone01" || result.Continuation != "next-token" {
		t.Fatalf("home pins response %d %s %+v", w.Code, w.Body.String(), result)
	}
	w = request("/api/listen-again/pins?continuation=next-token")
	if w.Code != 200 || calls != 2 {
		t.Fatalf("continuation response %d calls=%d %s", w.Code, calls, w.Body.String())
	}
	fail = true
	w = request("/api/listen-again/pins")
	if w.Code != 502 || calls != 3 {
		t.Fatalf("upstream failure status=%d calls=%d", w.Code, calls)
	}
}
