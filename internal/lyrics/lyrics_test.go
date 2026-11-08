package lyrics

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestLRCLIBSyncAndPlainAndTimeoutFallback(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("track_name") != "Song" {
			t.Errorf("query missing track")
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"plainLyrics":"hello\nworld","syncedLyrics":"[00:01.20]<00:01.20>Hello <00:01.60>world\n[00:02.00]Next"}`))
	}))
	defer server.Close()
	bad := ProviderFunc{id: "slow", fn: func(ctx context.Context, _ Track) (Document, error) { <-ctx.Done(); return Document{}, ctx.Err() }}
	s := New([]Provider{bad, LRCLIB{BaseURL: server.URL}}, Config{Priority: []string{"slow", "lrclib"}, Timeout: 20 * time.Millisecond})
	d, status, err := s.Lookup(context.Background(), Track{Title: "Song", Artist: "Artist"}, "")
	if err != nil {
		t.Fatal(err)
	}
	if len(status) != 2 || status[0].State != "timeout" || d.Provider != "lrclib" || len(d.Lines) != 2 || len(d.Lines[0].Words) != 2 {
		t.Fatalf("unexpected result: %#v %#v", d, status)
	}
}

func TestLookupConfigInvalidatesCacheAndPrefersWordTiming(t *testing.T) {
	plain := ProviderFunc{id: "plain", fn: func(context.Context, Track) (Document, error) {
		return Document{Plain: "plain", Lines: []Line{{Start: time.Second, Text: "plain"}}}, nil
	}}
	words := ProviderFunc{id: "words", fn: func(context.Context, Track) (Document, error) {
		return Document{Plain: "sync", Lines: []Line{{Start: time.Second, Text: "sync", Words: []Word{{Text: "sync", Start: time.Second}}}}}, nil
	}}
	s := New([]Provider{plain, words}, Config{Priority: []string{"plain", "words"}})
	track := Track{Title: "Song", Artist: "Artist", Album: "Album", Duration: time.Minute}
	d, _, e := s.Lookup(context.Background(), track, "")
	if e != nil || d.Provider != "plain" {
		t.Fatalf("expected default provider: %+v %v", d, e)
	}
	s.Configure(Config{Priority: []string{"plain", "words"}, PreferWords: true, Offset: 2 * time.Second})
	d, _, e = s.Lookup(context.Background(), track, "")
	if e != nil || d.Provider != "words" || d.Lines[0].Start != 3*time.Second || d.Lines[0].Words[0].Start != 3*time.Second {
		t.Fatalf("preference cache/timing failed: %+v %v", d, e)
	}
}

type ProviderFunc struct {
	id string
	fn func(context.Context, Track) (Document, error)
}

func (p ProviderFunc) ID() string                                          { return p.id }
func (p ProviderFunc) Lookup(c context.Context, t Track) (Document, error) { return p.fn(c, t) }
