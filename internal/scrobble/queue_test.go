package scrobble

import (
	"context"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/store"
)

type queueTransport func(*http.Request) (*http.Response, error)

func (f queueTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func queuedFixture(t *testing.T, response string) (*Manager, *store.Store, *int) {
	t.Helper()
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := s.SaveSecret("lastfm", Config{Key: "fixture", Secret: "fixture", Session: "fixture-session", User: "fixture"}); err != nil {
		t.Fatal(err)
	}
	m := New(s)
	calls := new(int)
	m.HTTP = &http.Client{Transport: queueTransport(func(r *http.Request) (*http.Response, error) {
		*calls++
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(response))}, nil
	})}
	if err := m.Enqueue("session", model.Item{ID: "abcdefghijk", Title: "Track", Artist: "Artist", Duration: 180, Kind: "song"}, 123); err != nil {
		t.Fatal(err)
	}
	return m, s, calls
}

func TestLastFMQueueRequiresAcknowledgement(t *testing.T) {
	for _, response := range []string{`{}`, `{"scrobbles":{"@attr":{"accepted":0,"ignored":1},"scrobble":{"ignoredMessage":{"code":"5"}}}}`} {
		m, s, _ := queuedFixture(t, response)
		m.Flush(context.Background())
		if m.Status().Pending != 1 || m.Status().Error == "" || New(s).Status().Pending != 1 || !m.pending[0].Next.After(time.Now()) {
			t.Fatal("unconfirmed/transient response lost queue", response, m.Status())
		}
	}
}
func TestLastFMQueueWriteFailureRetainsAcknowledgement(t *testing.T) {
	m, s, calls := queuedFixture(t, `{"scrobbles":{"@attr":{"accepted":1,"ignored":0}}}`)
	original := s.Dir
	s.Dir = filepath.Join(original, "missing-parent")
	defer func() { s.Dir = original }()
	m.Flush(context.Background())
	if m.Status().Pending != 1 || m.Status().Error == "" {
		t.Fatal("dequeue lost before durable write", m.Status())
	}
	s.Dir = original
	m.Flush(context.Background())
	if *calls != 1 || m.Status().Pending != 0 || New(s).Status().Pending != 0 {
		t.Fatal("acknowledgement re-sent or not persisted", *calls, m.Status())
	}
	raw, err := os.ReadFile(filepath.Join(original, "scrobble-pending.json"))
	if err != nil || strings.TrimSpace(string(raw)) != "[]" {
		t.Fatal("queue disk state differs", err, string(raw))
	}
}

func TestLastFMExplicitTerminalAcknowledgements(t *testing.T) {
	for _, response := range []string{
		`{"scrobbles":{"@attr":{"accepted":"1","ignored":"0"}}}`,
		`{"scrobbles":{"@attr":{"accepted":"0","ignored":"1"},"scrobble":{"ignoredMessage":{"code":"1"}}}}`,
		`{"scrobbles":{"@attr":{"accepted":0,"ignored":1},"scrobble":[{"ignoredMessage":{"code":"4"}}]}}`,
	} {
		m, s, calls := queuedFixture(t, response)
		m.Flush(context.Background())
		if *calls != 1 || m.Status().Pending != 0 || New(s).Status().Pending != 0 {
			t.Fatal("explicit acknowledgement not persisted", m.Status())
		}
		ignored := strings.Contains(response, `"code"`)
		if (m.Status().Error != "") != ignored {
			t.Fatal("accepted/ignored outcome not reflected", response, m.Status())
		}
	}
}

func TestLastFMDisconnectDeactivatesSessionBeforeFailedQueueClear(t *testing.T) {
	m, s, calls := queuedFixture(t, `{}`)
	path := filepath.Join(s.Dir, "scrobble-pending.json")
	backup := path + ".fixture"
	if err := os.Rename(path, backup); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = os.Remove(path); _ = os.Rename(backup, path) }()
	if err := m.Disconnect(); err == nil {
		t.Fatal("queue failure hidden")
	}
	if m.Status().Connected || m.Status().Pending != 1 {
		t.Fatal("durably removed session remained active", m.Status())
	}
	m.Flush(context.Background())
	if *calls != 0 {
		t.Fatal("partial disconnect still dispatched", *calls)
	}
	var cfg Config
	if err := s.LoadSecret("lastfm", &cfg); err != nil || cfg.Session != "" {
		t.Fatal("session not removed from secret", err)
	}
}

func TestLastFMSessionChangeRequiresDurableQueueBinding(t *testing.T) {
	m, s, _ := queuedFixture(t, `{}`)
	m.HTTP = &http.Client{Transport: queueTransport(func(*http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(`{"session":{"key":"replacement-session","name":"Fixture"}}`))}, nil
	})}
	m.token = "fixture-auth-token"
	path := filepath.Join(s.Dir, "scrobble-pending.json")
	backup := path + ".fixture"
	if err := os.Rename(path, backup); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = os.Remove(path); _ = os.Rename(backup, path) }()
	if err := m.Complete(context.Background()); err == nil {
		t.Fatal("session replaced despite queue binding write failure")
	}
	var cfg Config
	if err := s.LoadSecret("lastfm", &cfg); err != nil || cfg.Session != "fixture-session" || m.cfg.Session != "fixture-session" {
		t.Fatal("failed change replaced credential", err)
	}
	raw, err := os.ReadFile(backup)
	if err != nil || strings.Contains(string(raw), "fixture-session") || !strings.Contains(string(raw), lastFMCredential(m.cfg)) {
		t.Fatal("queue binding leaked or lost session identity", err)
	}
}

func TestLastFMSessionCompletionPreservesConcurrentPause(t *testing.T) {
	m, _, _ := queuedFixture(t, `{}`)
	m.HTTP = &http.Client{Transport: queueTransport(func(*http.Request) (*http.Response, error) {
		if err := m.Pause(true); err != nil {
			t.Error(err)
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(`{"session":{"key":"replacement-session","name":"Fixture"}}`))}, nil
	})}
	m.token = "fixture-auth-token"
	if err := m.Complete(context.Background()); err != nil {
		t.Fatal(err)
	}
	if !m.Status().Paused || m.Status().Held != 1 {
		t.Fatal("auth completion lost concurrent policy/queue state", m.Status())
	}
}

func TestLastFMQueueCannotMoveToReplacementSession(t *testing.T) {
	m, s, _ := queuedFixture(t, `{}`)
	session := "replacement-session"
	var sent []string
	m.HTTP = &http.Client{Transport: queueTransport(func(r *http.Request) (*http.Response, error) {
		if err := r.ParseForm(); err != nil {
			t.Fatal(err)
		}
		response := `{"scrobbles":{"@attr":{"accepted":1,"ignored":0}}}`
		if r.Form.Get("method") == "auth.getSession" {
			response = `{"session":{"key":"` + session + `","name":"Fixture"}}`
		} else {
			sent = append(sent, r.Form.Get("sk"))
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(response))}, nil
	})}
	m.token = "fixture-auth-token"
	if err := m.Complete(context.Background()); err != nil {
		t.Fatal(err)
	}
	m.Flush(context.Background())
	if len(sent) != 0 || m.Status().Pending != 1 {
		t.Fatal("old scrobble sent with replacement session", sent, m.Status())
	}
	if err := m.Enqueue("new-session", model.Item{ID: "lmnopqrstuv", Title: "New track", Artist: "Artist", Kind: "song", Duration: 180}, 124); err != nil {
		t.Fatal(err)
	}
	m.Flush(context.Background())
	if len(sent) != 1 || sent[0] != "replacement-session" || m.Status().Pending != 1 {
		t.Fatal("held entry blocked new session", sent, m.Status())
	}
	reloaded := New(s)
	reloaded.HTTP = m.HTTP
	reloaded.Flush(context.Background())
	if len(sent) != 1 {
		t.Fatal("reload lost session binding", sent)
	}
	session = "fixture-session"
	reloaded.token = "fixture-auth-token"
	if err := reloaded.Complete(context.Background()); err != nil {
		t.Fatal(err)
	}
	reloaded.Flush(context.Background())
	if len(sent) != 2 || sent[1] != "fixture-session" || reloaded.Status().Pending != 0 {
		t.Fatal("original session could not drain retained entry", sent, reloaded.Status())
	}
}
