package integrations

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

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

func TestListenBrainzAcknowledgementSurvivesQueueWriteFailure(t *testing.T) {
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	m := NewListenBrainz(s)
	if err := m.Configure("fixture-token-long-enough"); err != nil {
		t.Fatal(err)
	}
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls++; _, _ = w.Write([]byte(`{"status":"ok"}`)) }))
	defer server.Close()
	m.HTTP = server.Client()
	m.Endpoint = server.URL
	if err := m.QueueListen("session", model.Item{ID: "abcdefghijk", Title: "Track", Artist: "Artist", Kind: "song", Duration: 180}, 123); err != nil {
		t.Fatal(err)
	}
	original := s.Dir
	s.Dir = filepath.Join(original, "missing-parent")
	defer func() { s.Dir = original }()
	m.Flush(context.Background())
	if m.Status().Pending != 1 || m.Status().Error == "" {
		t.Fatal("acknowledged listen lost before durable dequeue", m.Status())
	}
	s.Dir = original
	m.Flush(context.Background())
	if calls != 1 || m.Status().Pending != 0 || NewListenBrainz(s).Status().Pending != 0 {
		t.Fatal("acknowledgement was re-sent or not persisted", calls, m.Status())
	}
}

func TestListenBrainzRetryDelayNeverExceedsEightMinutes(t *testing.T) {
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	m := NewListenBrainz(s)
	if err := m.Configure("fixture-token-long-enough"); err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(503) }))
	defer server.Close()
	m.HTTP = server.Client()
	m.Endpoint = server.URL
	if err := m.QueueListen("session", model.Item{ID: "abcdefghijk", Title: "Track", Artist: "Artist", Kind: "song", Duration: 180}, 123); err != nil {
		t.Fatal(err)
	}
	for attempt := 1; attempt <= 8; attempt++ {
		m.queue[0].Next = time.Time{}
		before := time.Now()
		m.Flush(context.Background())
		delay := m.queue[0].Next.Sub(before)
		if delay < 2*time.Minute || delay > 8*time.Minute+time.Second {
			t.Fatalf("attempt %d retry delay %v", attempt, delay)
		}
	}
}

func TestListenBrainzCapsLegacyRetryDeadlineOnReload(t *testing.T) {
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	records := []listenRecord{{ID: "session", Next: time.Now().Add(4 * time.Hour), Attempts: 8}}
	if err := s.Write("listenbrainz-queue.json", records); err != nil {
		t.Fatal(err)
	}
	before := time.Now()
	m := NewListenBrainz(s)
	if len(m.queue) != 1 || m.queue[0].Next.Sub(before) > 8*time.Minute+time.Second {
		t.Fatal("legacy retry not capped", m.queue)
	}
	reloaded := NewListenBrainz(s)
	if len(reloaded.queue) != 1 || !reloaded.queue[0].Next.Equal(m.queue[0].Next) {
		t.Fatal("normalized deadline not persisted")
	}
}

func TestListenBrainzQueueStaysWithItsCredential(t *testing.T) {
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	m := NewListenBrainz(s)
	oldToken, newToken := "old-fixture-token-long-enough", "new-fixture-token-long-enough"
	var titles []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Payload []struct {
				Metadata struct {
					Title string `json:"track_name"`
				} `json:"track_metadata"`
			} `json:"payload"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
		}
		titles = append(titles, body.Payload[0].Metadata.Title)
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	}))
	defer server.Close()
	m.HTTP = server.Client()
	m.Endpoint = server.URL
	if err := m.Configure(oldToken); err != nil {
		t.Fatal(err)
	}
	if err := m.QueueListen("old", model.Item{ID: "abcdefghijk", Title: "Old credential track", Artist: "Artist", Duration: 180, Kind: "song"}, 123); err != nil {
		t.Fatal(err)
	}
	if err := m.Configure(newToken); err != nil {
		t.Fatal(err)
	}
	m.Flush(context.Background())
	if len(titles) != 0 || m.Status().Pending != 1 {
		t.Fatal("old listen transferred to new credential", titles, m.Status())
	}
	if err := m.QueueListen("new", model.Item{ID: "lmnopqrstuv", Title: "New credential track", Artist: "Artist", Duration: 180, Kind: "song"}, 124); err != nil {
		t.Fatal(err)
	}
	m.Flush(context.Background())
	if strings.Join(titles, ",") != "New credential track" || m.Status().Pending != 1 {
		t.Fatal("held listen blocked new credential", titles, m.Status())
	}
	m = NewListenBrainz(s)
	m.HTTP = server.Client()
	m.Endpoint = server.URL
	m.Flush(context.Background())
	if len(titles) != 1 {
		t.Fatal("reload lost credential isolation", titles)
	}
	if err := m.Configure(oldToken); err != nil {
		t.Fatal(err)
	}
	m.Flush(context.Background())
	if strings.Join(titles, ",") != "New credential track,Old credential track" || m.Status().Pending != 0 {
		t.Fatal("original credential could not drain retained listen", titles, m.Status())
	}
	raw, err := os.ReadFile(filepath.Join(s.Dir, "listenbrainz-queue.json"))
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), oldToken) || strings.Contains(string(raw), newToken) {
		t.Fatal("queue exposed credential")
	}
}

func TestListenBrainzDisconnectStopsSendingEvenIfQueueClearFails(t *testing.T) {
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	m := NewListenBrainz(s)
	if err := m.Configure("fixture-token-long-enough"); err != nil {
		t.Fatal(err)
	}
	if err := m.QueueListen("session", model.Item{ID: "abcdefghijk", Title: "Track", Artist: "Artist", Duration: 180, Kind: "song"}, 123); err != nil {
		t.Fatal(err)
	}
	queuePath := filepath.Join(s.Dir, "listenbrainz-queue.json")
	backup := queuePath + ".fixture"
	if err := os.Rename(queuePath, backup); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(queuePath, 0700); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = os.Remove(queuePath); _ = os.Rename(backup, queuePath) }()
	if err := m.Disconnect(); err == nil {
		t.Fatal("queue write failure was hidden")
	}
	if m.Status().Configured || m.Status().Pending != 1 {
		t.Fatal("deleted credential remained active after partial disconnect", m.Status())
	}
	var token string
	if err := s.LoadSecret("listenbrainz", &token); !os.IsNotExist(err) {
		t.Fatal("credential still present", err)
	}
}

func TestListenBrainzLegacyBindingPrecedesCredentialChange(t *testing.T) {
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	oldToken, newToken := "old-fixture-token-long-enough", "new-fixture-token-long-enough"
	if err := s.SaveSecret("listenbrainz", oldToken); err != nil {
		t.Fatal(err)
	}
	if err := s.Write("listenbrainz-queue.json", []listenRecord{{ID: "legacy", Track: model.Item{Title: "Legacy track"}, Timestamp: 123}}); err != nil {
		t.Fatal(err)
	}
	m := NewListenBrainz(s)
	raw, err := os.ReadFile(filepath.Join(s.Dir, "listenbrainz-queue.json"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(raw), listenCredential(oldToken)) || strings.Contains(string(raw), oldToken) {
		t.Fatal("legacy binding not persisted safely")
	}
	queuePath := filepath.Join(s.Dir, "listenbrainz-queue.json")
	backup := queuePath + ".fixture"
	if err := os.Rename(queuePath, backup); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(queuePath, 0700); err != nil {
		t.Fatal(err)
	}
	restored := false
	restore := func() {
		if restored {
			return
		}
		restored = true
		_ = os.Remove(queuePath)
		_ = os.Rename(backup, queuePath)
	}
	defer restore()
	if err := m.Configure(newToken); err == nil {
		t.Fatal("credential changed despite binding write failure")
	}
	var token string
	if err := s.LoadSecret("listenbrainz", &token); err != nil || token != oldToken || m.token != oldToken {
		t.Fatal("failed rotation changed credential", err)
	}
	restore()
	if err := m.Configure(newToken); err != nil {
		t.Fatal(err)
	}
	if got := NewListenBrainz(s).Status(); got.Pending != 1 || got.Held != 1 {
		t.Fatal("reload moved legacy listen to new credential", got)
	}
}

func TestListenBrainzReconfigureWaitsForPlayingNowCompletion(t *testing.T) {
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	m := NewListenBrainz(s)
	if err := m.Configure("old-fixture-token-long-enough"); err != nil {
		t.Fatal(err)
	}
	started := make(chan struct{})
	release := make(chan struct{})
	defer func() {
		select {
		case <-release:
		default:
			close(release)
		}
	}()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { close(started); <-release; w.WriteHeader(500) }))
	defer server.Close()
	m.HTTP = server.Client()
	m.Endpoint = server.URL
	nowDone := make(chan struct{})
	go func() {
		m.SubmitPlayingNow(context.Background(), model.Item{ID: "abcdefghijk", Title: "Track", Artist: "Artist"})
		close(nowDone)
	}()
	<-started
	configured := make(chan error, 1)
	attempted := make(chan struct{})
	go func() { close(attempted); configured <- m.Configure("new-fixture-token-long-enough") }()
	<-attempted
	select {
	case err := <-configured:
		close(release)
		t.Fatal("configuration overtook an old response", err)
	case <-time.After(30 * time.Millisecond):
	}
	close(release)
	select {
	case err := <-configured:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("configuration did not resume")
	}
	<-nowDone
	if m.Status().Error != "" {
		t.Fatal("old playing-now failure changed new configuration", m.Status())
	}
}

func TestListenBrainzQueueRejectsStaleListeningState(t *testing.T) {
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	m := NewListenBrainz(s)
	if err := m.Configure("fixture-token-long-enough"); err != nil {
		t.Fatal(err)
	}
	before := m.ListeningState()
	if err := m.Pause(true); err != nil {
		t.Fatal(err)
	}
	if err := m.Pause(false); err != nil {
		t.Fatal(err)
	}
	track := model.Item{ID: "abcdefghijk", Title: "Track", Artist: "Artist", Duration: 180, Kind: "song"}
	if accepted, err := m.QueueListenForState("session", track, 123, &before); err != nil || accepted || m.Status().Pending != 0 {
		t.Fatal("stale eligibility was queued", accepted, err)
	}
	current := m.ListeningState()
	if accepted, err := m.QueueListenForState("session", track, 123, &current); err != nil || !accepted || m.Status().Pending != 1 {
		t.Fatal("active eligibility was not queued", accepted, err)
	}
}
