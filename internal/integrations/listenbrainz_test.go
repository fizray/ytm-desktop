package integrations

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/store"
)

func TestListenBrainzPayloadAndDurableQueue(t *testing.T) {
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	m := NewListenBrainz(s)
	m.HTTP = nil
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/1/submit-listens" || r.Header.Get("Authorization") != "Token fixture-token-long-enough" {
			t.Errorf("unexpected request %s %q", r.URL, r.Header.Get("Authorization"))
		}
		var v struct {
			ListenType string           `json:"listen_type"`
			Payload    []map[string]any `json:"payload"`
		}
		if json.NewDecoder(r.Body).Decode(&v) != nil {
			t.Fatal("bad JSON")
		}
		if v.ListenType != "single" || len(v.Payload) != 1 || v.Payload[0]["listened_at"] != float64(123) {
			t.Errorf("bad single payload: %#v", v)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	}))
	defer server.Close()
	m.HTTP = server.Client()
	m.Endpoint = server.URL + "/1/submit-listens"
	if err = m.Configure("fixture-token-long-enough"); err != nil {
		t.Fatal(err)
	}
	track := model.Item{ID: "abc12345678", Title: "Song", Artist: "Artist", Duration: 180, Kind: "song"}
	if err = m.QueueListen("session-1", track, 123); err != nil {
		t.Fatal(err)
	}
	if m.Status().Pending != 1 {
		t.Fatal("queue wasn't persisted")
	}
	m.Flush(context.Background())
	if m.Status().Pending != 0 {
		t.Fatalf("accepted listen still pending: %+v", m.Status())
	}
}

func TestPlayingNowOmitsTimestamp(t *testing.T) {
	p := trackPayload(model.Item{ID: "abc12345678", Title: "Title", Artist: "Artist", Duration: 180, Kind: "song"}, 0)
	if _, ok := p["listened_at"]; ok {
		t.Fatal("playing_now payload must omit listened_at")
	}
}
