package artwork

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"sync"
	"time"
)

type Query struct {
	ID, Title, Artist, Album, Thumbnail string
	DurationSeconds                     int
	ArtistOnly                          bool
}
type Result struct {
	Provider         string            `json:"provider"`
	AlbumArtworkURL  string            `json:"albumArtworkUrl,omitempty"`
	AlbumURL         string            `json:"albumUrl,omitempty"`
	ArtistArtworkURL string            `json:"artistArtworkUrl,omitempty"`
	ArtistLogoURL    string            `json:"artistLogoUrl,omitempty"`
	MotionURL        string            `json:"motionUrl,omitempty"`
	MotionStatus     string            `json:"motionStatus,omitempty"`
	ArtistURL        string            `json:"artistUrl,omitempty"`
	SignatureURL     string            `json:"signatureUrl,omitempty"`
	ReleaseDate      string            `json:"releaseDate,omitempty"`
	Year             int               `json:"year,omitempty"`
	Genres           []string          `json:"genres,omitempty"`
	Colors           map[string]string `json:"colors,omitempty"`
	Status           string            `json:"status"`
}
type Status struct {
	Provider string `json:"provider"`
	Enabled  bool   `json:"enabled"`
	State    string `json:"state"`
	Error    string `json:"error,omitempty"`
}
type Provider interface {
	ID() string
	Lookup(context.Context, Query) (Result, error)
}
type Config struct {
	Priority                  []string
	Disabled                  map[string]bool
	Metered, DisableOnMetered bool
}
type Service struct {
	mu        sync.Mutex
	providers map[string]Provider
	cfg       Config
	cache     map[string]Result
}

func New(providers []Provider, cfg Config) *Service {
	m := map[string]Provider{}
	for _, p := range providers {
		m[p.ID()] = p
	}
	return &Service{providers: m, cfg: cfg, cache: map[string]Result{}}
}
func (s *Service) Configure(c Config) {
	s.mu.Lock()
	s.cfg = c
	s.cache = map[string]Result{}
	s.mu.Unlock()
}
func (s *Service) Lookup(ctx context.Context, q Query) (Result, []Status) {
	s.mu.Lock()
	cfg := s.cfg
	key := strings.ToLower(fmt.Sprintf("%s\x00%s\x00%s\x00%s\x00%d\x00%t\x00%s\x00%s\x00%t", q.ID, q.Title, q.Artist, q.Album, q.DurationSeconds, q.ArtistOnly, strings.Join(cfg.Priority, ","), boolKey(cfg.Disabled), cfg.Metered && cfg.DisableOnMetered))
	if v, ok := s.cache[key]; ok {
		s.mu.Unlock()
		return v, []Status{{Provider: v.Provider, Enabled: true, State: "cached"}}
	}
	s.mu.Unlock()
	statuses := []Status{}
	for _, id := range cfg.Priority {
		if cfg.Disabled[id] {
			statuses = append(statuses, Status{Provider: id, State: "disabled"})
			continue
		}
		if cfg.Metered && cfg.DisableOnMetered {
			statuses = append(statuses, Status{Provider: id, State: "metered-disabled"})
			continue
		}
		p, ok := s.providers[id]
		if !ok {
			state := "unsupported"
			if id == "apple-music" {
				state = "configuration-required"
			}
			statuses = append(statuses, Status{Provider: id, Enabled: true, State: state})
			continue
		}
		ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
		v, e := p.Lookup(ctx, q)
		cancel()
		if e != nil {
			state := "failed"
			if errors.Is(e, ErrNotConfigured) {
				state = "configuration-required"
			}
			statuses = append(statuses, Status{Provider: id, Enabled: true, State: state, Error: e.Error()})
			continue
		}
		v.Provider = id
		v.Status = "ok"
		s.mu.Lock()
		s.cache[key] = v
		s.mu.Unlock()
		statuses = append(statuses, Status{Provider: id, Enabled: true, State: "ok"})
		return v, statuses
	}
	return Result{Status: "fallback"}, statuses
}
func boolKey(m map[string]bool) string {
	keys := make([]string, 0, len(m))
	for k, v := range m {
		if v {
			keys = append(keys, k)
		}
	}
	sortStrings(keys)
	return strings.Join(keys, ",")
}
func sortStrings(v []string) {
	for i := 1; i < len(v); i++ {
		for j := i; j > 0 && v[j] < v[j-1]; j-- {
			v[j], v[j-1] = v[j-1], v[j]
		}
	}
}
func matchURL(raw string, allowSuffix string) bool {
	u, e := url.Parse(raw)
	if e != nil || u.Scheme != "https" || u.User != nil {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == allowSuffix || strings.HasSuffix(host, "."+allowSuffix)
}

var ErrNotConfigured = errors.New("provider requires configuration")
