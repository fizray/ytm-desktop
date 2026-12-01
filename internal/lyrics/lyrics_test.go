package lyrics

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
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

func TestLRCLIBUserAgentAndDurationBounds(t *testing.T) {
	var gotUA, gotDuration string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotUA = r.Header.Get("User-Agent")
		gotDuration = r.URL.Query().Get("duration")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"plainLyrics":"hello"}`))
	}))
	defer server.Close()

	provider := LRCLIB{BaseURL: server.URL}
	if _, err := provider.Lookup(context.Background(), Track{Title: "Song", Artist: "Artist", Duration: 213 * time.Second}); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(gotUA, "ytmd/") || strings.Contains(gotUA, "http") || strings.Contains(gotUA, "@") {
		t.Fatalf("expected identified ytmd User-Agent without invented URL/contact, got %q", gotUA)
	}
	if gotDuration != "213" {
		t.Fatalf("expected duration=213, got %q", gotDuration)
	}

	if _, err := provider.Lookup(context.Background(), Track{Title: "Long", Artist: "Artist", Duration: 4000 * time.Second}); err != nil {
		t.Fatal(err)
	}
	if gotDuration != "" {
		t.Fatalf("expected out-of-range duration >3600s to be omitted, got %q", gotDuration)
	}
}

func TestLRCLIBHonorsRetryAfterOn429And503(t *testing.T) {
	t.Run("retries 503 after Retry-After delay", func(t *testing.T) {
		var hits atomic.Int32
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if hits.Add(1) == 1 {
				w.Header().Set("Retry-After", "2")
				w.WriteHeader(http.StatusServiceUnavailable)
				_, _ = w.Write([]byte(`{"statusCode":503,"name":"ServerOverloaded"}`))
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"plainLyrics":"recovered"}`))
		}))
		defer server.Close()

		var slept []time.Duration
		now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
		p := LRCLIB{
			BaseURL: server.URL,
			now:     func() time.Time { return now },
			jitter:  func(d time.Duration) time.Duration { return d / 10 },
			sleep: func(_ context.Context, d time.Duration) error {
				slept = append(slept, d)
				now = now.Add(d)
				return nil
			},
		}
		doc, err := p.Lookup(context.Background(), Track{Title: "Song", Artist: "Artist"})
		if err != nil || doc.Plain != "recovered" || hits.Load() != 2 {
			t.Fatalf("expected retry recovery: doc=%+v err=%v hits=%d", doc, err, hits.Load())
		}
		if len(slept) != 1 || slept[0] < 2*time.Second {
			t.Fatalf("expected sleep >= 2s honoring Retry-After, got %v", slept)
		}
	})

	t.Run("retries non-JSON edge 429 after Retry-After", func(t *testing.T) {
		var hits atomic.Int32
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if hits.Add(1) == 1 {
				w.Header().Set("Retry-After", "1")
				w.Header().Set("Content-Type", "text/plain")
				w.WriteHeader(http.StatusTooManyRequests)
				_, _ = w.Write([]byte("Too Many Requests"))
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"plainLyrics":"ok after 429"}`))
		}))
		defer server.Close()

		var slept time.Duration
		now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
		p := LRCLIB{
			BaseURL: server.URL,
			now:     func() time.Time { return now },
			jitter:  func(time.Duration) time.Duration { return 0 },
			sleep: func(_ context.Context, d time.Duration) error {
				slept += d
				now = now.Add(d)
				return nil
			},
		}
		doc, err := p.Lookup(context.Background(), Track{Title: "Song", Artist: "Artist"})
		if err != nil || doc.Plain != "ok after 429" || slept != time.Second {
			t.Fatalf("unexpected 429 retry result: doc=%+v err=%v slept=%v", doc, err, slept)
		}
	})

	t.Run("enforces long Retry-After cooldown across requests", func(t *testing.T) {
		var hits atomic.Int32
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			hits.Add(1)
			w.Header().Set("Retry-After", "60")
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"statusCode":429,"name":"RateLimitExceeded"}`))
		}))
		defer server.Close()

		now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
		p := LRCLIB{
			BaseURL: server.URL,
			now:     func() time.Time { return now },
			jitter:  func(time.Duration) time.Duration { return 0 },
			sleep: func(_ context.Context, d time.Duration) error {
				t.Fatalf("should not sleep for long Retry-After %v", d)
				return nil
			},
		}
		if _, err := p.Lookup(context.Background(), Track{Title: "Song", Artist: "Artist"}); err == nil {
			t.Fatal("expected error on 429 with long Retry-After")
		}
		now = now.Add(5 * time.Second)
		if _, err := p.Lookup(context.Background(), Track{Title: "Song", Artist: "Artist"}); err == nil {
			t.Fatal("expected cooldown error during Retry-After window")
		}
		if hits.Load() != 1 {
			t.Fatalf("expected second request during cooldown to be suppressed, hits=%d", hits.Load())
		}
	})
}

func TestLRCLIBSupportsHasWordSyncAndLyricsfileSafely(t *testing.T) {
	t.Run("uses word-synced lyricsfile when hasWordSync is true", func(t *testing.T) {
		lyricsfile := strings.Join([]string{
			`version: "1.0"`,
			`metadata:`,
			`  title: Fixture`,
			`lines:`,
			`- text: "Second line "`,
			`  start_ms: 4000`,
			`  words:`,
			`  - text: "Second "`,
			`    start_ms: 4000`,
			`  - text: line`,
			`    start_ms: 4500`,
			`- text: "Don't stop \"now\""`,
			`  start_ms: 1500`,
			`  words:`,
			`  - text: 'Don''t'`,
			`    start_ms: 1500`,
			`  - text: "stop "`,
			`    start_ms: 1800`,
			`  - text: "\"now\""`,
			`    start_ms: 2100`,
		}, "\n")
		payload, _ := json.Marshal(map[string]any{
			"instrumental": false,
			"hasWordSync":  true,
			"plainLyrics":  "Don't stop \"now\"\nSecond line",
			"syncedLyrics": "[00:01.50]Don't stop \"now\"\n[00:04.00]Second line",
			"lyricsfile":   lyricsfile,
		})
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write(payload)
		}))
		defer server.Close()

		doc, err := (LRCLIB{BaseURL: server.URL}).Lookup(context.Background(), Track{Title: "Fixture", Artist: "Artist"})
		if err != nil {
			t.Fatal(err)
		}
		if len(doc.Lines) != 2 {
			t.Fatalf("expected 2 sorted lines, got %+v", doc.Lines)
		}
		if doc.Lines[0].Start != 1500*time.Millisecond || doc.Lines[0].Text != `Don't stop "now"` || len(doc.Lines[0].Words) != 3 {
			t.Fatalf("unexpected first line: %+v", doc.Lines[0])
		}
		if doc.Lines[0].Words[0].Text != "Don't" || doc.Lines[0].Words[2].Text != `"now"` || doc.Lines[0].Words[2].Start != 2100*time.Millisecond {
			t.Fatalf("unexpected parsed words: %+v", doc.Lines[0].Words)
		}
		if doc.Lines[1].Start != 4000*time.Millisecond || len(doc.Lines[1].Words) != 2 {
			t.Fatalf("unexpected second line: %+v", doc.Lines[1])
		}
	})

	t.Run("drops reversed word timing in lyricsfile without dropping text", func(t *testing.T) {
		lines := ParseLyricsfile(strings.Join([]string{
			`lines:`,
			`- text: "First second"`,
			`  start_ms: 1000`,
			`  words:`,
			`  - text: "First"`,
			`    start_ms: 2000`,
			`  - text: "second"`,
			`    start_ms: 1500`,
			`- text: "Valid words"`,
			`  start_ms: 4000`,
			`  words:`,
			`  - text: "Valid"`,
			`    start_ms: 4000`,
			`  - text: "words"`,
			`    start_ms: 4500`,
		}, "\n"))
		if len(lines) != 2 || lines[0].Text != "First second" || len(lines[0].Words) != 0 || len(lines[1].Words) != 2 {
			t.Fatalf("unexpected lyricsfile fallback: %+v", lines)
		}
	})

	t.Run("falls back to syncedLyrics when lyricsfile is malformed", func(t *testing.T) {
		payload, _ := json.Marshal(map[string]any{
			"hasWordSync":  true,
			"plainLyrics":  "Fallback line",
			"syncedLyrics": "[00:02.00]Fallback line",
			"lyricsfile":   ":::not valid yaml:::\n\t\t- broken",
		})
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write(payload)
		}))
		defer server.Close()

		doc, err := (LRCLIB{BaseURL: server.URL}).Lookup(context.Background(), Track{Title: "Fixture", Artist: "Artist"})
		if err != nil || len(doc.Lines) != 1 || doc.Lines[0].Text != "Fallback line" {
			t.Fatalf("expected syncedLyrics fallback: doc=%+v err=%v", doc, err)
		}
	})

	t.Run("returns error for instrumental tracks with no lyrics", func(t *testing.T) {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"instrumental":true,"hasWordSync":false,"plainLyrics":null,"syncedLyrics":null}`))
		}))
		defer server.Close()

		if _, err := (LRCLIB{BaseURL: server.URL}).Lookup(context.Background(), Track{Title: "Inst", Artist: "Artist"}); err == nil {
			t.Fatal("expected error for instrumental track")
		}
	})
}
