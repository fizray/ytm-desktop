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
	MeteredMode               string
	AutoMetered               func() bool
}

func (c Config) EffectiveMetered() bool {
	switch c.MeteredMode {
	case "metered":
		return true
	case "unmetered":
		return false
	default:
		return c.Metered || (c.AutoMetered != nil && c.AutoMetered())
	}
}

type Service struct {
	mu        sync.Mutex
	providers map[string]Provider
	cfg       Config
	cache     map[string]resultCache
}

type resultCache struct {
	result  Result
	expires time.Time
}

func New(providers []Provider, cfg Config) *Service {
	m := map[string]Provider{}
	var appleStore *AppleMusic
	for _, p := range providers {
		if p == nil {
			continue
		}
		m[p.ID()] = p
		if am, ok := p.(*AppleMusic); ok {
			appleStore = am
		}
	}
	if _, ok := m["tidal"]; !ok {
		m["tidal"] = NewTidalCanvas()
	}
	if _, ok := m["community"]; !ok {
		m["community"] = NewCommunityCanvas()
	}
	if _, ok := m["spotify"]; !ok {
		if appleStore != nil {
			m["spotify"] = NewSpotifyCanvas(appleStore.store)
		} else {
			m["spotify"] = NewSpotifyCanvas(nil)
		}
	}
	return &Service{providers: m, cfg: cfg, cache: map[string]resultCache{}}
}

func (s *Service) Register(p Provider) {
	if p == nil {
		return
	}
	s.mu.Lock()
	if s.providers == nil {
		s.providers = map[string]Provider{}
	}
	s.providers[p.ID()] = p
	s.cache = map[string]resultCache{}
	s.mu.Unlock()
}

func (s *Service) Provider(id string) Provider {
	s.mu.Lock()
	defer s.mu.Unlock()
	if p, ok := s.providers[id]; ok {
		return p
	}
	if id == "apple" {
		return s.providers["apple-music"]
	}
	return nil
}

func (s *Service) ClearCache() {
	s.mu.Lock()
	s.cache = map[string]resultCache{}
	s.mu.Unlock()
}

func (s *Service) SetAutoMetered(fn func() bool, mode string) {
	s.mu.Lock()
	if s.cfg.AutoMetered == nil && fn != nil {
		s.cfg.AutoMetered = fn
	}
	if s.cfg.MeteredMode == "" && mode != "" {
		s.cfg.MeteredMode = mode
	}
	s.mu.Unlock()
}

func (s *Service) Configure(c Config) {
	s.mu.Lock()
	s.cfg = c
	s.cache = map[string]resultCache{}
	s.mu.Unlock()
}
func (s *Service) Lookup(ctx context.Context, q Query) (Result, []Status) {
	s.mu.Lock()
	cfg := s.cfg
	s.mu.Unlock()
	meteredBlocked := cfg.EffectiveMetered() && cfg.DisableOnMetered
	key := strings.ToLower(fmt.Sprintf("%s\x00%s\x00%s\x00%s\x00%d\x00%t\x00%s\x00%s\x00%t", q.ID, q.Title, q.Artist, q.Album, q.DurationSeconds, q.ArtistOnly, strings.Join(cfg.Priority, ","), boolKey(cfg.Disabled), meteredBlocked))
	s.mu.Lock()
	if v, ok := s.cache[key]; ok && time.Now().Before(v.expires) {
		s.mu.Unlock()
		return v.result, []Status{{Provider: v.result.Provider, Enabled: true, State: "cached"}}
	}
	delete(s.cache, key)
	s.mu.Unlock()
	statuses := []Status{}
	var combined Result
	hasMotion := false
	hasArtwork := false
	for _, id := range cfg.Priority {
		if cfg.Disabled[id] {
			statuses = append(statuses, Status{Provider: id, State: "disabled"})
			continue
		}
		if meteredBlocked {
			statuses = append(statuses, Status{Provider: id, State: "metered-disabled"})
			continue
		}
		p := s.Provider(id)
		if p == nil {
			state := "unsupported"
			if id == "apple-music" || id == "apple" || id == "spotify" {
				state = "configuration-required"
			}
			statuses = append(statuses, Status{Provider: id, Enabled: true, State: state})
			continue
		}
		callCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
		v, e := p.Lookup(callCtx, q)
		cancel()
		if e != nil {
			if ctx.Err() != nil {
				return Result{Status: "fallback"}, statuses
			}
			state := "failed"
			if errors.Is(e, ErrNotConfigured) {
				state = "configuration-required"
			}
			statuses = append(statuses, Status{Provider: id, Enabled: true, State: state, Error: e.Error()})
			continue
		}
		statuses = append(statuses, Status{Provider: id, Enabled: true, State: "ok"})
		if !hasArtwork && (v.AlbumArtworkURL != "" || v.ArtistArtworkURL != "" || v.ArtistLogoURL != "" || v.SignatureURL != "") {
			motionURL, motionStatus := combined.MotionURL, combined.MotionStatus
			combined = v
			combined.Provider = id
			if motionURL != "" {
				combined.MotionURL = motionURL
				combined.MotionStatus = motionStatus
			}
			hasArtwork = true
		}
		if !hasMotion && v.MotionURL != "" {
			if !hasArtwork {
				combined.Provider = id
			}
			combined.MotionURL = v.MotionURL
			combined.MotionStatus = v.MotionStatus
			hasMotion = true
		}
		if hasArtwork && hasMotion {
			break
		}
	}
	if hasArtwork || hasMotion {
		combined.Status = "ok"
		if ctx.Err() == nil {
			s.mu.Lock()
			s.cache[key] = resultCache{result: combined, expires: time.Now().Add(communityCacheTTL)}
			s.mu.Unlock()
		}
		return combined, statuses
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
