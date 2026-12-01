package scrobble

import (
	"context"
	"crypto/md5"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/store"
)

type Config struct {
	Key     string `json:"key"`
	Secret  string `json:"secret"`
	Session string `json:"session"`
	User    string `json:"user"`
	Paused  bool   `json:"paused"`
}
type Pending struct {
	ID           string     `json:"id"`
	Track        model.Item `json:"track"`
	Timestamp    int64      `json:"timestamp"`
	Attempts     int        `json:"attempts"`
	Next         time.Time  `json:"next"`
	Acknowledged bool       `json:"acknowledged,omitempty"`
	ResultError  string     `json:"resultError,omitempty"`
	Credential   string     `json:"credential,omitempty"`
}
type Status struct {
	Configured bool   `json:"configured"`
	Connected  bool   `json:"connected"`
	User       string `json:"user"`
	Paused     bool   `json:"paused"`
	Pending    int    `json:"pending"`
	Held       int    `json:"held,omitempty"`
	Error      string `json:"error,omitempty"`
}
type Manager struct {
	mu                sync.Mutex
	sendMu            sync.Mutex
	Store             *store.Store
	HTTP              *http.Client
	cfg               Config
	pending           []Pending
	token             string
	lastError         string
	listeningRevision uint64
}

func New(s *store.Store) *Manager {
	m := &Manager{Store: s, HTTP: &http.Client{Timeout: 15 * time.Second}, pending: []Pending{}}
	_ = s.LoadSecret("lastfm", &m.cfg)
	_ = s.Read("scrobble-pending.json", &m.pending)
	changed := false
	for i := range m.pending {
		if m.pending[i].Credential == "" {
			m.pending[i].Credential = lastFMCredential(m.cfg)
			changed = true
		}
	}
	if changed {
		if err := s.Write("scrobble-pending.json", m.pending); err != nil {
			m.lastError = "Antrean Last.fm gagal disimpan"
		}
	}
	return m
}
func Signature(v url.Values, secret string) string {
	keys := []string{}
	for k := range v {
		if k != "format" && k != "callback" && k != "api_sig" {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	var b strings.Builder
	for _, k := range keys {
		b.WriteString(k)
		b.WriteString(v.Get(k))
	}
	b.WriteString(secret)
	sum := md5.Sum([]byte(b.String()))
	return hex.EncodeToString(sum[:])
}
func Eligible(duration int, listened float64) bool {
	return EligibleWithPolicy(duration, listened, Policy{})
}

// Policy controls local eligibility while retaining ListenBrainz/Last.fm's
// default half-track-or-four-minutes rule.
type Policy struct {
	MinTrackSeconds    int
	MinListenedSeconds float64
	MinPercent         float64
}

func EligibleWithPolicy(duration int, listened float64, p Policy) bool {
	minimum := max(30, p.MinTrackSeconds)
	if duration <= minimum || listened < p.MinListenedSeconds {
		return false
	}
	threshold := float64(duration) / 2
	if threshold > 240 {
		threshold = 240
	}
	if p.MinPercent > 0 {
		percentThreshold := float64(duration) * p.MinPercent / 100
		if percentThreshold > threshold {
			threshold = percentThreshold
		}
	}
	return listened >= threshold
}
func (m *Manager) Status() Status {
	m.mu.Lock()
	defer m.mu.Unlock()
	held := 0
	owner := lastFMCredential(m.cfg)
	for _, p := range m.pending {
		if !p.Acknowledged && (m.cfg.Session == "" || p.Credential != owner) {
			held++
		}
	}
	return Status{Configured: m.cfg.Key != "", Connected: m.cfg.Session != "", User: m.cfg.User, Paused: m.cfg.Paused, Pending: len(m.pending), Held: held, Error: m.lastError}
}

func (m *Manager) ListeningState() ListeningState {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.listeningStateLocked()
}
func (m *Manager) listeningStateLocked() ListeningState {
	return ListeningState{Credential: lastFMCredential(m.cfg), Revision: m.listeningRevision, Active: m.cfg.Session != "" && !m.cfg.Paused}
}
func lastFMCredential(cfg Config) string {
	if cfg.Session == "" {
		return "unbound"
	}
	digest := sha256.Sum256([]byte(cfg.Key + "\x00" + cfg.Session))
	return hex.EncodeToString(digest[:])
}
func (m *Manager) call(ctx context.Context, cfg Config, v url.Values) (map[string]any, error) {
	v.Set("api_key", cfg.Key)
	v.Set("api_sig", Signature(v, cfg.Secret))
	v.Set("format", "json")
	req, _ := http.NewRequestWithContext(ctx, "POST", "https://ws.audioscrobbler.com/2.0/", strings.NewReader(v.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := m.HTTP.Do(req)
	if err != nil {
		return nil, errors.New("Last.fm tidak dapat dijangkau")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("Last.fm HTTP %d", res.StatusCode)
	}
	var out map[string]any
	if json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&out) != nil {
		return nil, errors.New("Respons Last.fm tidak valid")
	}
	if out["error"] != nil {
		return nil, fmt.Errorf("Last.fm: %v", out["message"])
	}
	return out, nil
}
func (m *Manager) Configure(key, secret string) error {
	if len(key) != 32 || len(secret) != 32 {
		return errors.New("API key dan shared secret Last.fm harus masing-masing 32 karakter")
	}
	m.sendMu.Lock()
	defer m.sendMu.Unlock()
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.cfg.Session != "" {
		return errors.New("Putuskan akun Last.fm sebelum mengganti kredensial")
	}
	next := Config{Key: key, Secret: secret}
	if err := m.Store.SaveSecret("lastfm", next); err != nil {
		return err
	}
	m.cfg = next
	return nil
}
func (m *Manager) Begin(ctx context.Context) (string, error) {
	m.sendMu.Lock()
	defer m.sendMu.Unlock()
	m.mu.Lock()
	cfg := m.cfg
	m.mu.Unlock()
	if cfg.Key == "" {
		return "", errors.New("Isi kredensial aplikasi Last.fm di pengaturan terlebih dahulu")
	}
	out, err := m.call(ctx, cfg, url.Values{"method": {"auth.getToken"}})
	if err != nil {
		return "", err
	}
	token, _ := out["token"].(string)
	if token == "" {
		return "", errors.New("Token Last.fm tidak tersedia")
	}
	m.mu.Lock()
	m.token = token
	m.mu.Unlock()
	return "https://www.last.fm/api/auth/?api_key=" + url.QueryEscape(cfg.Key) + "&token=" + url.QueryEscape(token), nil
}
func (m *Manager) Complete(ctx context.Context) error {
	m.sendMu.Lock()
	defer m.sendMu.Unlock()
	m.mu.Lock()
	cfg, token := m.cfg, m.token
	m.mu.Unlock()
	if token == "" {
		return errors.New("Hubungkan Last.fm terlebih dahulu")
	}
	out, err := m.call(ctx, cfg, url.Values{"method": {"auth.getSession"}, "token": {token}})
	if err != nil {
		return err
	}
	session, _ := out["session"].(map[string]any)
	key, _ := session["key"].(string)
	name, _ := session["name"].(string)
	if key == "" {
		return errors.New("Last.fm belum memberikan sesi")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if key != m.cfg.Session && len(m.pending) > 0 {
		if err := m.Store.Write("scrobble-pending.json", m.pending); err != nil {
			return err
		}
	}
	cfg = m.cfg
	cfg.Session = key
	cfg.User = name
	if err = m.Store.SaveSecret("lastfm", cfg); err != nil {
		return err
	}
	m.cfg = cfg
	m.listeningRevision++
	m.token = ""
	m.lastError = ""
	return nil
}
func (m *Manager) Pause(v bool) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	next := m.cfg
	next.Paused = v
	if err := m.Store.SaveSecret("lastfm", next); err != nil {
		return err
	}
	if m.cfg.Paused != next.Paused {
		m.listeningRevision++
	}
	m.cfg = next
	return nil
}
func (m *Manager) Disconnect() error {
	m.sendMu.Lock()
	defer m.sendMu.Unlock()
	m.mu.Lock()
	defer m.mu.Unlock()
	next := m.cfg
	next.Session = ""
	next.User = ""
	if err := m.Store.SaveSecret("lastfm", next); err != nil {
		return err
	}
	m.cfg = next
	m.listeningRevision++
	m.token = ""
	if err := m.Store.Write("scrobble-pending.json", []Pending{}); err != nil {
		m.lastError = "Antrean Last.fm gagal disimpan"
		return err
	}
	m.pending = []Pending{}
	m.token = ""
	m.lastError = ""
	return nil
}
func (m *Manager) NowPlaying(ctx context.Context, t model.Item) {
	m.sendMu.Lock()
	defer m.sendMu.Unlock()
	t = model.NormalizeItem(t)
	m.mu.Lock()
	cfg := m.cfg
	m.mu.Unlock()
	if cfg.Session == "" || cfg.Paused {
		return
	}
	_, _ = m.call(ctx, cfg, url.Values{"method": {"track.updateNowPlaying"}, "sk": {cfg.Session}, "artist": {t.Artist}, "track": {t.Title}, "duration": {strconv.Itoa(t.Duration)}})
}
func (m *Manager) Enqueue(id string, t model.Item, stamp int64) error {
	_, err := m.EnqueueForState(id, t, stamp, nil)
	return err
}
func (m *Manager) EnqueueForState(id string, t model.Item, stamp int64, expected *ListeningState) (bool, error) {
	t = model.NormalizeItem(t)
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.cfg.Session == "" || m.cfg.Paused {
		return false, nil
	}
	if expected != nil {
		current := m.listeningStateLocked()
		if !expected.Active || current.Credential != expected.Credential || current.Revision != expected.Revision {
			return false, nil
		}
	}
	for _, p := range m.pending {
		if p.ID == id {
			return p.Credential == lastFMCredential(m.cfg), nil
		}
	}
	next := append(append([]Pending{}, m.pending...), Pending{ID: id, Track: t, Timestamp: stamp, Credential: lastFMCredential(m.cfg)})
	if err := m.Store.Write("scrobble-pending.json", next); err != nil {
		return false, err
	}
	m.pending = next
	return true, nil
}
func (m *Manager) Flush(ctx context.Context) {
	if !m.sendMu.TryLock() {
		return
	}
	defer m.sendMu.Unlock()
	m.mu.Lock()
	cfg := m.cfg
	if cfg.Session == "" || cfg.Paused || len(m.pending) == 0 {
		m.mu.Unlock()
		return
	}
	index := -1
	owner := lastFMCredential(cfg)
	for i, p := range m.pending {
		if p.Acknowledged || p.Credential == owner {
			index = i
			break
		}
	}
	if index < 0 {
		m.mu.Unlock()
		return
	}
	p := m.pending[index]
	p.Track = model.NormalizeItem(p.Track)
	m.mu.Unlock()
	if !p.Acknowledged && time.Now().Before(p.Next) {
		return
	}
	var err error
	resultError := p.ResultError
	if !p.Acknowledged {
		var out map[string]any
		out, err = m.call(ctx, cfg, url.Values{"method": {"track.scrobble"}, "sk": {cfg.Session}, "artist[0]": {p.Track.Artist}, "track[0]": {p.Track.Title}, "timestamp[0]": {strconv.FormatInt(p.Timestamp, 10)}, "duration[0]": {strconv.Itoa(p.Track.Duration)}})
		if err == nil {
			resultError, err = scrobbleAcknowledgement(out)
		}
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if index >= len(m.pending) || m.pending[index].ID != p.ID {
		return
	}
	if err == nil {
		next := append(append([]Pending{}, m.pending[:index]...), m.pending[index+1:]...)
		if e := m.Store.Write("scrobble-pending.json", next); e != nil {
			m.pending[index].Acknowledged = true
			m.pending[index].ResultError = resultError
			m.lastError = "Antrean Last.fm gagal disimpan"
			return
		}
		m.pending = next
		m.lastError = resultError
	} else {
		m.lastError = err.Error()
		m.pending[index].Attempts++
		n := m.pending[index].Attempts
		if n > 8 {
			n = 8
		}
		m.pending[index].Next = time.Now().Add(time.Duration(1<<n) * time.Minute)
	}
	if err != nil {
		if e := m.Store.Write("scrobble-pending.json", m.pending); e != nil {
			m.lastError = "Antrean Last.fm gagal disimpan"
		}
	}
}

func scrobbleAcknowledgement(out map[string]any) (string, error) {
	sc, _ := out["scrobbles"].(map[string]any)
	attr, _ := sc["@attr"].(map[string]any)
	if fmt.Sprint(attr["accepted"]) == "1" && fmt.Sprint(attr["ignored"]) == "0" {
		return "", nil
	}
	if fmt.Sprint(attr["accepted"]) == "0" && fmt.Sprint(attr["ignored"]) == "1" {
		item := sc["scrobble"]
		if items, ok := item.([]any); ok && len(items) == 1 {
			item = items[0]
		}
		record, _ := item.(map[string]any)
		message, _ := record["ignoredMessage"].(map[string]any)
		code := fmt.Sprint(message["code"])
		if code == "<nil>" {
			attributes, _ := message["@attr"].(map[string]any)
			code = fmt.Sprint(attributes["code"])
		}
		switch code {
		case "1", "2", "3", "4":
			return "Last.fm mengabaikan scrobble (kode " + code + "); metadata atau timestamp perlu diperiksa", nil
		case "5":
			return "", errors.New("Batas harian scrobble Last.fm tercapai; kiriman tetap dalam antrean")
		}
	}
	return "", errors.New("Last.fm tidak memberikan konfirmasi scrobble yang valid")
}
