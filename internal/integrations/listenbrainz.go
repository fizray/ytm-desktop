package integrations

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/scrobble"
	"ytmusic-desktop/internal/store"
)

type ListenBrainzStatus struct {
	Configured bool   `json:"configured"`
	Paused     bool   `json:"paused"`
	Pending    int    `json:"pending"`
	Held       int    `json:"held,omitempty"`
	Error      string `json:"error,omitempty"`
}
type ListenBrainzConfig struct {
	Paused bool `json:"paused"`
}
type listenRecord struct {
	ID           string     `json:"id"`
	Track        model.Item `json:"track"`
	Timestamp    int64      `json:"listenedAt"`
	Attempts     int        `json:"attempts"`
	Next         time.Time  `json:"next"`
	Acknowledged bool       `json:"acknowledged,omitempty"`
	Credential   string     `json:"credential,omitempty"`
}
type ListenBrainz struct {
	mu                sync.Mutex
	sendMu            sync.Mutex
	Store             *store.Store
	HTTP              *http.Client
	Endpoint          string
	token             string
	cfg               ListenBrainzConfig
	queue             []listenRecord
	lastErr           string
	listeningRevision uint64
}

func NewListenBrainz(s *store.Store) *ListenBrainz {
	m := &ListenBrainz{Store: s, HTTP: &http.Client{Timeout: 12 * time.Second}, Endpoint: "https://api.listenbrainz.org/1/submit-listens", queue: []listenRecord{}}
	_ = s.LoadSecret("listenbrainz", &m.token)
	_ = s.Read("listenbrainz-config.json", &m.cfg)
	_ = s.Read("listenbrainz-queue.json", &m.queue)
	changed := false
	ceiling := time.Now().Add(8 * time.Minute)
	for i := range m.queue {
		if m.queue[i].Credential == "" {
			m.queue[i].Credential = listenCredential(m.token)
			changed = true
		}
		if m.queue[i].Next.After(ceiling) {
			m.queue[i].Next = ceiling
			changed = true
		}
	}
	if changed {
		if err := s.Write("listenbrainz-queue.json", m.queue); err != nil {
			m.lastErr = "ListenBrainz queue persistence failed"
		}
	}
	return m
}
func (m *ListenBrainz) Status() ListenBrainzStatus {
	m.mu.Lock()
	defer m.mu.Unlock()
	held := 0
	owner := listenCredential(m.token)
	for _, record := range m.queue {
		if !record.Acknowledged && (m.token == "" || record.Credential != owner) {
			held++
		}
	}
	return ListenBrainzStatus{Configured: m.token != "", Paused: m.cfg.Paused, Pending: len(m.queue), Held: held, Error: m.lastErr}
}
func listenCredential(token string) string {
	if token == "" {
		return "unbound"
	}
	digest := sha256.Sum256([]byte(token))
	return hex.EncodeToString(digest[:])
}

func (m *ListenBrainz) ListeningState() scrobble.ListeningState {
	m.mu.Lock()
	defer m.mu.Unlock()
	return scrobble.ListeningState{Credential: listenCredential(m.token), Revision: m.listeningRevision, Active: m.token != "" && !m.cfg.Paused}
}
func (m *ListenBrainz) Configure(token string) error {
	token = strings.TrimSpace(token)
	if len(token) < 16 || len(token) > 512 || strings.ContainsAny(token, " \r\n\t") {
		return errors.New("ListenBrainz token format is invalid")
	}
	m.sendMu.Lock()
	defer m.sendMu.Unlock()
	m.mu.Lock()
	defer m.mu.Unlock()
	if token != m.token && len(m.queue) > 0 {
		if err := m.Store.Write("listenbrainz-queue.json", m.queue); err != nil {
			return err
		}
	}
	if err := m.Store.SaveSecret("listenbrainz", token); err != nil {
		return err
	}
	if m.token != token {
		m.listeningRevision++
	}
	m.token = token
	m.lastErr = ""
	return nil
}
func (m *ListenBrainz) Pause(v bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	next := m.cfg
	next.Paused = v
	if err := m.Store.Write("listenbrainz-config.json", next); err != nil {
		return err
	}
	if m.cfg.Paused != next.Paused {
		m.listeningRevision++
	}
	m.cfg = next
	return nil
}
func (m *ListenBrainz) Disconnect() error {
	m.sendMu.Lock()
	defer m.sendMu.Unlock()
	m.mu.Lock()
	defer m.mu.Unlock()
	if err := m.Store.DeleteSecret("listenbrainz"); err != nil {
		return err
	}
	m.token = ""
	m.listeningRevision++
	if err := m.Store.Write("listenbrainz-queue.json", []listenRecord{}); err != nil {
		m.lastErr = "ListenBrainz queue persistence failed"
		return err
	}
	m.token = ""
	m.queue = nil
	m.lastErr = ""
	return nil
}
func (m *ListenBrainz) QueueListen(id string, t model.Item, stamp int64) error {
	_, err := m.QueueListenForState(id, t, stamp, nil)
	return err
}
func (m *ListenBrainz) QueueListenForState(id string, t model.Item, stamp int64, expected *scrobble.ListeningState) (bool, error) {
	t = model.NormalizeItem(t)
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.token == "" || m.cfg.Paused {
		return false, nil
	}
	if expected != nil && (!expected.Active || listenCredential(m.token) != expected.Credential || m.listeningRevision != expected.Revision) {
		return false, nil
	}
	for _, q := range m.queue {
		if q.ID == id {
			return q.Credential == listenCredential(m.token), nil
		}
	}
	next := append(append([]listenRecord{}, m.queue...), listenRecord{ID: id, Track: t, Timestamp: stamp, Credential: listenCredential(m.token)})
	if err := m.Store.Write("listenbrainz-queue.json", next); err != nil {
		return false, err
	}
	m.queue = next
	return true, nil
}
func (m *ListenBrainz) SubmitPlayingNow(ctx context.Context, t model.Item) {
	m.sendMu.Lock()
	defer m.sendMu.Unlock()
	m.mu.Lock()
	token, paused := m.token, m.cfg.Paused
	m.mu.Unlock()
	if token == "" || paused {
		return
	}
	err := m.submit(ctx, token, "playing_now", trackPayload(t, 0))
	m.mu.Lock()
	defer m.mu.Unlock()
	if err != nil {
		m.lastErr = err.Error()
	} else {
		m.lastErr = ""
	}
}
func trackPayload(t model.Item, stamp int64) map[string]any {
	t = model.NormalizeItem(t)
	metadata := map[string]any{"artist_name": t.Artist, "track_name": t.Title, "additional_info": map[string]any{"duration": t.Duration, "origin_url": "https://music.youtube.com/watch?v=" + t.ID, "submission_client": "ytmusic-desktop"}}
	if t.Album != "" {
		metadata["release_name"] = t.Album
	}
	out := map[string]any{"track_metadata": metadata}
	if stamp != 0 {
		out["listened_at"] = stamp
	}
	return out
}
func (m *ListenBrainz) submit(ctx context.Context, token, kind string, payload map[string]any) error {
	body, err := json.Marshal(map[string]any{"listen_type": kind, "payload": []any{payload}})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, m.Endpoint, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Token "+token)
	req.Header.Set("Content-Type", "application/json")
	res, err := m.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("ListenBrainz HTTP %d", res.StatusCode)
	}
	var out struct {
		Status string `json:"status"`
	}
	if json.NewDecoder(res.Body).Decode(&out) != nil || out.Status != "ok" {
		return errors.New("ListenBrainz returned an invalid acknowledgement")
	}
	return nil
}
func (m *ListenBrainz) Flush(ctx context.Context) {
	if !m.sendMu.TryLock() {
		return
	}
	defer m.sendMu.Unlock()
	m.mu.Lock()
	token := m.token
	if token == "" || m.cfg.Paused || len(m.queue) == 0 {
		m.mu.Unlock()
		return
	}
	index := -1
	owner := listenCredential(token)
	for i, record := range m.queue {
		if record.Acknowledged || record.Credential == owner {
			index = i
			break
		}
	}
	if index < 0 {
		m.mu.Unlock()
		return
	}
	p := m.queue[index]
	m.mu.Unlock()
	if !p.Acknowledged && time.Now().Before(p.Next) {
		return
	}
	var err error
	if !p.Acknowledged {
		err = m.submit(ctx, token, "single", trackPayload(p.Track, p.Timestamp))
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if index >= len(m.queue) || m.queue[index].ID != p.ID {
		return
	}
	if err == nil {
		next := append(append([]listenRecord{}, m.queue[:index]...), m.queue[index+1:]...)
		if e := m.Store.Write("listenbrainz-queue.json", next); e != nil {
			m.queue[index].Acknowledged = true
			m.lastErr = "ListenBrainz queue persistence failed"
			return
		}
		m.queue = next
		m.lastErr = ""
	} else {
		m.queue[index].Attempts++
		n := m.queue[index].Attempts
		if n > 3 {
			n = 3
		}
		m.queue[index].Next = time.Now().Add(time.Duration(1<<n) * time.Minute)
		m.lastErr = err.Error()
	}
	if err != nil {
		if e := m.Store.Write("listenbrainz-queue.json", m.queue); e != nil {
			m.lastErr = "ListenBrainz queue persistence failed"
		}
	}
}
