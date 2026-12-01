package scrobble

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/store"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestPersistentRetryDeduplicationAndDisconnect(t *testing.T) {
	s, e := store.New(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	m := New(s)
	m.cfg = Config{Key: strings.Repeat("a", 32), Secret: strings.Repeat("b", 32), Session: "test-session", User: "listener"}
	if e = s.SaveSecret("lastfm", m.cfg); e != nil {
		t.Fatal(e)
	}
	track := model.Item{ID: "abcdefghijk", Title: "Song", Artist: "Artist", Duration: 200, Kind: "song"}
	for i := 0; i < 2; i++ {
		if e = m.Enqueue("play-one", track, 1700000000); e != nil {
			t.Fatal(e)
		}
	}
	if len(m.pending) != 1 {
		t.Fatal("duplicate pending item")
	}
	m = New(s)
	if len(m.pending) != 1 {
		t.Fatal("pending submission not restored")
	}
	requests := 0
	m.HTTP = &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		requests++
		return &http.Response{StatusCode: 503, Body: io.NopCloser(strings.NewReader("offline")), Header: make(http.Header)}, nil
	})}
	m.Flush(context.Background())
	if len(m.pending) != 1 || m.pending[0].Attempts != 1 || !m.pending[0].Next.After(time.Now()) {
		t.Fatal("transient failure was not scheduled")
	}
	m.Flush(context.Background())
	if requests != 1 {
		t.Fatal("retry ignored backoff")
	}
	m.pending[0].Next = time.Time{}
	m.HTTP = &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if e := r.ParseForm(); e != nil {
			t.Fatal(e)
		}
		if r.Form.Get("artist[0]") != "Artist" || r.Form.Get("timestamp[0]") != "1700000000" || r.Form.Get("api_sig") == "" {
			t.Fatal("missing signed submission metadata")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"scrobbles":{"@attr":{"accepted":"1","ignored":"0"}}}`)), Header: make(http.Header)}, nil
	})}
	m.Flush(context.Background())
	if len(m.pending) != 0 {
		t.Fatal("accepted item remained pending")
	}
	if e = m.Enqueue("play-two", track, 1700000001); e != nil {
		t.Fatal(e)
	}
	if e = m.Disconnect(); e != nil {
		t.Fatal(e)
	}
	restored := New(s)
	if restored.Status().Connected || len(restored.pending) != 0 {
		t.Fatal("disconnect retained session or pending data")
	}
}
func TestPauseDoesNotQueueBackfill(t *testing.T) {
	s, _ := store.New(t.TempDir())
	m := New(s)
	m.cfg = Config{Session: "session", Paused: true}
	if e := m.Enqueue("paused", model.Item{ID: "abcdefghijk"}, 1700000000); e != nil {
		t.Fatal(e)
	}
	if len(m.pending) != 0 {
		t.Fatal("paused listening was queued")
	}
}

func TestLegacyHomeMetadataIsCleanForNowPlayingAndPending(t *testing.T) {
	s, _ := store.New(t.TempDir())
	m := New(s)
	m.cfg = Config{Key: strings.Repeat("a", 32), Secret: strings.Repeat("b", 32), Session: "test-session"}
	track := model.Item{ID: "abcdefghijk", Title: "5X", Artist: "Song • Don Toliver", Kind: "song", Duration: 132}
	methods := map[string]bool{}
	m.HTTP = &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		_ = r.ParseForm()
		method := r.Form.Get("method")
		methods[method] = true
		artist := r.Form.Get("artist")
		if method == "track.scrobble" {
			artist = r.Form.Get("artist[0]")
		}
		if artist != "Don Toliver" {
			t.Errorf("%s artist=%q", method, artist)
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"scrobbles":{"@attr":{"accepted":"1","ignored":"0"}}}`)), Header: make(http.Header)}, nil
	})}
	m.NowPlaying(context.Background(), track)
	// Simulate a pending entry saved by the previous build.
	if err := s.SaveSecret("lastfm", m.cfg); err != nil {
		t.Fatal(err)
	}
	if err := s.Write("scrobble-pending.json", []Pending{{ID: "legacy", Track: track, Timestamp: 1700000000}}); err != nil {
		t.Fatal(err)
	}
	client := m.HTTP
	m = New(s)
	m.HTTP = client
	m.Flush(context.Background())
	if len(methods) != 2 || len(m.pending) != 0 {
		t.Fatalf("requests=%v pending=%v", methods, m.pending)
	}
}
