package app

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"ytmusic-desktop/internal/model"
)

func TestDisabledListenBrainzRetainsQueueWithoutSending(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls.Add(1); _, _ = w.Write([]byte(`{"status":"ok"}`)) }))
	defer server.Close()
	b.ListenBrainz.HTTP = server.Client()
	b.ListenBrainz.Endpoint = server.URL
	if err := b.ListenBrainz.Configure("fixture-token-long-enough"); err != nil {
		t.Fatal(err)
	}
	track := model.Item{ID: "abcdefghijk", Title: "Track", Artist: "Artist", Duration: 180, Kind: "song"}
	if err := b.ListenBrainz.QueueListen("session", track, 123); err != nil {
		t.Fatal(err)
	}
	b.flushListenBrainz(context.Background())
	b.listenBrainzPlayingNow(context.Background(), track)
	if calls.Load() != 0 || b.ListenBrainz.Status().Pending != 1 {
		t.Fatal("disabled integration sent or discarded queue", calls.Load(), b.ListenBrainz.Status())
	}
	b.mu.Lock()
	b.Features.ListenBrainzEnabled = true
	b.mu.Unlock()
	if err := b.ListenBrainz.Pause(true); err != nil {
		t.Fatal(err)
	}
	b.flushListenBrainz(context.Background())
	b.listenBrainzPlayingNow(context.Background(), track)
	if calls.Load() != 0 || b.ListenBrainz.Status().Pending != 1 {
		t.Fatal("paused integration sent or discarded queue", calls.Load())
	}
	if err := b.ListenBrainz.Pause(false); err != nil {
		t.Fatal(err)
	}
	b.listenBrainzPlayingNow(context.Background(), track)
	b.flushListenBrainz(context.Background())
	if calls.Load() != 2 || b.ListenBrainz.Status().Pending != 0 {
		t.Fatal("resume did not send playing-now and queued listen", calls.Load(), b.ListenBrainz.Status())
	}
}

func TestPrimaryArtistOnlyRemovesExplicitFeatures(t *testing.T) {
	for _, name := range []string{"Main featuring Guest feat. Other", "İsim feat. Guest", "Main Artist (feat. Guest)"} {
		want := "Main"
		if name == "İsim feat. Guest" {
			want = "İsim"
		}
		if name == "Main Artist (feat. Guest)" {
			want = "Main Artist"
		}
		if got := primaryArtist(model.Item{Artist: name}, true).Artist; got != want {
			t.Errorf("primary artist %q => %q, want %q", name, got, want)
		}
		if got := primaryArtist(model.Item{Artist: name}, false).Artist; got != name {
			t.Fatal("disabled preference changed metadata", got)
		}
	}
	for _, name := range []string{"AC/DC", "Earth, Wind & Fire"} {
		if got := primaryArtist(model.Item{Artist: name}, true).Artist; got != name {
			t.Fatalf("artist name corrupted: %q -> %q", name, got)
		}
	}
	if got := primaryArtist(model.Item{Artist: "Main Artist feat. Guest"}, true).Artist; got != "Main Artist" {
		t.Fatalf("featured artist marker not stripped: %q", got)
	}
}
