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

type ProviderFunc struct {
	id string
	fn func(context.Context, Track) (Document, error)
}

func (p ProviderFunc) ID() string                                          { return p.id }
func (p ProviderFunc) Lookup(c context.Context, t Track) (Document, error) { return p.fn(c, t) }
