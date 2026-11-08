package music

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestTrackingURLScope(t *testing.T) {
	for _, raw := range []string{"https://s.youtube.com/api/stats/playback?x=1", "https://music.youtube.com/api/stats/watchtime"} {
		if !trackingURL(raw) {
			t.Errorf("rejected official stats URL %s", raw)
		}
	}
	for _, raw := range []string{"http://s.youtube.com/api/stats/playback", "https://youtube.com.evil.example/api/stats/playback", "https://s.youtube.com/watch?v=x", "https://user:pass@s.youtube.com/api/stats/playback"} {
		if trackingURL(raw) {
			t.Errorf("accepted unsafe URL %s", raw)
		}
	}
}
func TestPlaybackIntervalsExcludeSeekedGap(t *testing.T) {
	h := NewHistory(New())
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	s := &historySession{ctx: ctx, cancel: cancel, intervals: []interval{}, urls: map[string]string{}}
	h.sessions["play"] = s
	h.Tick("play", 5, 5, true)
	h.Tick("play", 100, 0, true)
	h.Tick("play", 105, 5, true)
	if s.heard != 10 || len(s.intervals) != 2 || s.intervals[0].End != 5 || s.intervals[1].Start != 100 {
		t.Fatalf("seek became listening: %+v", s.intervals)
	}
	h.Reset()
	if ctx.Err() == nil || len(h.sessions) != 0 {
		t.Fatal("account reset retained active reporter")
	}
}

type historyTransport func(*http.Request) (*http.Response, error)

func (f historyTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestStatsCookiesNeverGoToOtherHosts(t *testing.T) {
	c := New()
	calls := 0
	c.HTTP = &http.Client{Transport: historyTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.Header.Get("Cookie") != "app-session" {
			t.Fatal("missing signed account session")
		}
		if r.URL.Query().Get("cpn") != "nonce" {
			t.Fatal("missing playback nonce")
		}
		return &http.Response{StatusCode: 204, Body: io.NopCloser(strings.NewReader("")), Header: make(http.Header)}, nil
	})}
	h := NewHistory(c)
	s := &historySession{cookies: "app-session", cpn: "nonce", urls: map[string]string{"playback": "https://evil.example/api/stats/playback"}}
	if h.ping(context.Background(), s, "playback", nil) == nil || calls != 0 {
		t.Fatal("sent credentials to untrusted host")
	}
	s.urls["playback"] = "https://s.youtube.com/api/stats/playback"
	if e := h.ping(context.Background(), s, "playback", nil); e != nil || calls != 1 {
		t.Fatalf("official ping: %v", e)
	}
}

func TestPlayerTimestampFallsBackFromHomepageToPublicMetadata(t *testing.T) {
	c := New()
	paths := []string{}
	c.HTTP = &http.Client{Transport: historyTransport(func(r *http.Request) (*http.Response, error) {
		paths = append(paths, r.URL.Path)
		body := `{"INNERTUBE_CLIENT_VERSION":"1.test"}`
		if strings.HasPrefix(r.URL.Path, "/embed/") {
			body = `{"jsUrl":"/s/player/test/player_embed/base.js"}`
		} else if strings.HasSuffix(r.URL.Path, "base.js") {
			body = `var config={signatureTimestamp:20760};`
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header)}, nil
	})}
	stamp, e := c.timestamp(context.Background(), "abcdefghijk")
	if e != nil || stamp != 20760 || len(paths) != 3 {
		t.Fatalf("metadata fallback: %d %v %v", stamp, e, paths)
	}
	_, _ = c.timestamp(context.Background(), "abcdefghijk")
	if len(paths) != 3 {
		t.Fatal("timestamp cache refetched unchanged metadata")
	}
}
