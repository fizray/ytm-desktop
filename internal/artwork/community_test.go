package artwork

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func TestCommunityCanvasExactMatchCacheAndAlbumGuard(t *testing.T) {
	var manifestCalls, headCalls atomic.Int32
	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/canvas.json":
			manifestCalls.Add(1)
			_ = json.NewEncoder(w).Encode([]communityEntry{
				{Song: "Song (Official Video)", Artist: "Artist", Album: "Album", URL: server.URL + "/clip.mp4"},
				{Song: "Song", Artist: "Artist feat. Guest", URL: server.URL + "/other.mp4"},
			})
		case "/clip.mp4", "/other.mp4":
			if r.Method != http.MethodHead {
				t.Errorf("clip validation used %s instead of HEAD", r.Method)
			}
			headCalls.Add(1)
			w.Header().Set("Content-Type", "video/mp4")
			w.WriteHeader(http.StatusOK)
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	p := NewCommunityCanvas()
	p.BaseURL, p.HTTP, p.AllowLocalHTTP = server.URL+"/canvas.json", server.Client(), true

	if _, err := p.Lookup(context.Background(), Query{Title: "Song (Official Video)", Artist: "Artist Live"}); err == nil {
		t.Fatal("accepted a fuzzy title/artist query")
	}
	if _, err := p.Lookup(context.Background(), Query{Title: "Song", Artist: "Artist", Album: "Different Album"}); err == nil {
		t.Fatal("accepted a mismatched listed album")
	}
	got, err := p.Lookup(context.Background(), Query{Title: "Song (Official Video)", Artist: "Artist", Album: "Album"})
	if err != nil || got.MotionURL != server.URL+"/clip.mp4" || got.MotionStatus != "available" {
		t.Fatalf("exact lookup = %+v, %v", got, err)
	}
	if _, err = p.Lookup(context.Background(), Query{Title: "Song (Official Video)", Artist: "Artist", Album: "Album"}); err != nil {
		t.Fatal(err)
	}
	if manifestCalls.Load() != 1 || headCalls.Load() != 1 {
		t.Fatalf("cache failed: manifest=%d clip=%d", manifestCalls.Load(), headCalls.Load())
	}
	if time.Until(p.manifest.expires) > communityCacheTTL || time.Until(p.manifest.expires) <= communityCacheTTL-time.Second {
		t.Fatalf("manifest cache is not 30 minutes: %s remaining", time.Until(p.manifest.expires))
	}
}

func TestCommunityCanvasRejectsUnsafeAndOversizedManifestEntries(t *testing.T) {
	p := NewCommunityCanvas()
	body := []byte(`[{"song":"Song","artist":"Artist","url":"http://example.com/clip.mp4"},{"song":"Song","artist":"Artist","url":"https://127.0.0.1/clip.mp4"},{"song":"東京","artist":"宇多田ヒカル","url":"https://cdn.example/clip.mp4"}]`)
	got, err := p.parseManifest(body)
	if err != nil || len(got) != 1 || got[0].Song != "東京" {
		t.Fatalf("manifest validation = %+v, %v", got, err)
	}
	if _, err = p.parseManifest(make([]byte, communityBodyLimit+1)); err == nil {
		t.Fatal("oversize manifest should not parse")
	}
}

type fixedArtworkProvider struct {
	id     string
	result Result
}

func (p fixedArtworkProvider) ID() string { return p.id }
func (p fixedArtworkProvider) Lookup(context.Context, Query) (Result, error) {
	return p.result, nil
}

func TestServiceCombinesStaticArtworkWithPrioritizedCommunityMotion(t *testing.T) {
	var calls atomic.Int32
	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/canvas.json" {
			calls.Add(1)
			_, _ = w.Write([]byte(`[{"song":"Song","artist":"Artist","album":"Album","url":"` + server.URL + `/clip.mp4"}]`))
			return
		}
		w.Header().Set("Content-Type", "video/mp4")
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()
	community := NewCommunityCanvas()
	community.BaseURL, community.HTTP, community.AllowLocalHTTP = server.URL+"/canvas.json", server.Client(), true
	service := New([]Provider{
		fixedArtworkProvider{id: "itunes", result: Result{AlbumArtworkURL: "https://images.example/album.jpg"}},
		community,
	}, Config{Priority: []string{"community", "itunes"}})
	got, statuses := service.Lookup(context.Background(), Query{Title: "Song", Artist: "Artist", Album: "Album"})
	if got.AlbumArtworkURL != "https://images.example/album.jpg" || got.MotionURL != server.URL+"/clip.mp4" || got.Provider != "itunes" || len(statuses) != 2 {
		t.Fatalf("combined artwork = %+v, statuses=%+v", got, statuses)
	}
}

func TestServiceMeteredPreferenceSkipsCommunityNetwork(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		_, _ = w.Write([]byte(`[]`))
	}))
	defer server.Close()
	community := NewCommunityCanvas()
	community.BaseURL, community.HTTP, community.AllowLocalHTTP = server.URL+"/canvas.json", server.Client(), true
	service := New([]Provider{community}, Config{Priority: []string{"community"}, Metered: true, DisableOnMetered: true})
	got, statuses := service.Lookup(context.Background(), Query{Title: "Song", Artist: "Artist"})
	if got.Status != "fallback" || calls.Load() != 0 || len(statuses) != 1 || statuses[0].State != "metered-disabled" {
		t.Fatalf("metered lookup = %+v, statuses=%+v, requests=%d", got, statuses, calls.Load())
	}
}

func TestCommunityCanvasRequestCancellationDoesNotCachePartialManifest(t *testing.T) {
	started := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(started)
		<-r.Context().Done()
	}))
	defer server.Close()
	p := NewCommunityCanvas()
	p.BaseURL, p.HTTP, p.AllowLocalHTTP = server.URL+"/canvas.json", server.Client(), true
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { _, err := p.Lookup(ctx, Query{Title: "Song", Artist: "Artist"}); done <- err }()
	<-started
	cancel()
	select {
	case err := <-done:
		if err == nil {
			t.Fatal("canceled request unexpectedly succeeded")
		}
	case <-time.After(time.Second):
		t.Fatal("canceled manifest request did not stop")
	}
	if len(p.manifest.entries) != 0 || !p.manifest.expires.IsZero() {
		t.Fatal("canceled response populated the manifest cache")
	}
}
