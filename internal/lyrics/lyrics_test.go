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

func TestPreferWordsKeepsBestTimingAndProviderPriority(t *testing.T) {
	for _, order := range [][]string{{"first", "second", "plain"}, {"plain", "first", "second"}} {
		provider := func(id string, doc Document) Provider {
			return ProviderFunc{id: id, fn: func(context.Context, Track) (Document, error) { return doc, nil }}
		}
		s := New([]Provider{provider("first", Document{Lines: []Line{{Start: time.Second, Text: "first"}}, Plain: "first"}), provider("second", Document{Lines: []Line{{Start: 2 * time.Second, Text: "second"}}, Plain: "second"}), provider("plain", Document{Plain: "plain"})}, Config{Priority: order, PreferWords: true})
		d, _, err := s.Lookup(context.Background(), Track{Title: "Fixture"}, "")
		if err != nil || d.Provider != "first" || len(d.Lines) != 1 {
			t.Fatal("word preference lost best available timing/priority", d.Provider, len(d.Lines), err)
		}
	}
}

func TestParseLRCRejectsReversedWordTimingWithoutReorderingText(t *testing.T) {
	lines := ParseLRC("[00:01.00]<00:02.00>First <00:01.50>second\n[00:04.00]<00:04.00>Valid <00:04.50>words")
	if len(lines) != 2 || lines[0].Text != "First second" || len(lines[0].Words) != 0 || len(lines[1].Words) != 2 {
		t.Fatal("invalid word timing should retain line text and valid next line", lines)
	}
}

func TestManualProviderDoesNotReplaceAutomaticCache(t *testing.T) {
	providers := []Provider{}
	for _, id := range []string{"first", "manual"} {
		id := id
		providers = append(providers, ProviderFunc{id: id, fn: func(context.Context, Track) (Document, error) { return Document{Plain: id}, nil }})
	}
	s := New(providers, Config{Priority: []string{"first", "manual"}})
	track := Track{Title: "Fixture"}
	if _, _, err := s.Lookup(context.Background(), track, "manual"); err != nil {
		t.Fatal(err)
	}
	document, _, err := s.Lookup(context.Background(), track, "")
	if err != nil || document.Provider != "first" {
		t.Fatal("manual selection poisoned automatic lookup", document.Provider, err)
	}
}

func TestReconfigurationCannotBeOverwrittenByOldLookup(t *testing.T) {
	started, release := make(chan struct{}), make(chan struct{})
	first := ProviderFunc{id: "first", fn: func(context.Context, Track) (Document, error) {
		close(started)
		<-release
		return Document{Plain: "old"}, nil
	}}
	second := ProviderFunc{id: "second", fn: func(context.Context, Track) (Document, error) { return Document{Plain: "new"}, nil }}
	s := New([]Provider{first, second}, Config{Priority: []string{"first"}})
	track := Track{Title: "Fixture"}
	done := make(chan struct{})
	go func() { _, _, _ = s.Lookup(context.Background(), track, ""); close(done) }()
	<-started
	s.Configure(Config{Priority: []string{"second"}})
	close(release)
	<-done
	document, _, err := s.Lookup(context.Background(), track, "")
	if err != nil || document.Provider != "second" {
		t.Fatal("old lookup repopulated changed configuration", document.Provider, err)
	}
}
