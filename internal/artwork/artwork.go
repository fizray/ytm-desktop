package artwork

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/url"
	"strings"
	"sync"
	"time"
)

const artworkCacheTTL = 30 * time.Minute

type Query struct {
	ID, Title, Artist, Album, Thumbnail string
	DurationSeconds                     int
	ArtistOnly                          bool
}

type Result struct {
	Provider          string            `json:"provider"`
	AlbumArtworkURL   string            `json:"albumArtworkUrl,omitempty"`
	AlbumURL          string            `json:"albumUrl,omitempty"`
	ArtistArtworkURL  string            `json:"artistArtworkUrl,omitempty"`
	ArtistLogoURL     string            `json:"artistLogoUrl,omitempty"`
	MotionURL         string            `json:"motionUrl,omitempty"`
	MotionFallbackURL string            `json:"motionFallbackUrl,omitempty"`
	MotionStatus      string            `json:"motionStatus,omitempty"`
	ArtistURL         string            `json:"artistUrl,omitempty"`
	ReleaseDate       string            `json:"releaseDate,omitempty"`
	Year              int               `json:"year,omitempty"`
	Genres            []string          `json:"genres,omitempty"`
	Colors            map[string]string `json:"colors,omitempty"`
	Status            string            `json:"status"`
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
	Priority []string
	Disabled map[string]bool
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
	var appleStore secretVault
	for _, p := range providers {
		if p == nil {
			continue
		}
		m[p.ID()] = p
	}
	if _, ok := m["apple-music"]; !ok {
		m["apple-music"] = NewAppleMusic()
	}
	if _, ok := m["tidal"]; !ok {
		m["tidal"] = NewTidalCanvas()
	}
	if _, ok := m["spotify"]; !ok {
		m["spotify"] = newSpotifyCanvasWithVault(appleStore)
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

	preservePreviewCover := !q.ArtistOnly && strings.TrimSpace(q.Thumbnail) != ""
	key := strings.ToLower(fmt.Sprintf(
		"%s\x00%s\x00%s\x00%s\x00%d\x00%t\x00%t\x00%s\x00%s",
		q.ID, q.Title, q.Artist, q.Album, q.DurationSeconds, q.ArtistOnly, preservePreviewCover,
		strings.Join(cfg.Priority, ","), boolKey(cfg.Disabled),
	))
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
	hasMetadata := false
	hasTransientFailure := false

	for _, id := range cfg.Priority {
		if cfg.Disabled[id] {
			statuses = append(statuses, Status{Provider: id, State: "disabled"})
			continue
		}
		p := s.Provider(id)
		if p == nil {
			state := "unsupported"
			if id == "spotify" {
				state = "configuration-required"
			}
			statuses = append(statuses, Status{Provider: id, Enabled: true, State: state})
			continue
		}
		callCtx, cancel := context.WithTimeout(ctx, 18*time.Second)
		v, e := p.Lookup(callCtx, q)
		cancel()
		if e != nil {
			if ctx.Err() != nil {
				return Result{Status: "fallback"}, statuses
			}
			state := "failed"
			if errors.Is(e, ErrNotConfigured) {
				state = "configuration-required"
			} else {
				hasTransientFailure = true
			}
			statuses = append(statuses, Status{Provider: id, Enabled: true, State: state, Error: e.Error()})
			continue
		}
		statuses = append(statuses, Status{Provider: id, Enabled: true, State: "ok"})

		// Keep YouTube Music's own preview cover authoritative for tracks that
		// already carry one so preview and now-playing artwork never diverge.
		if preservePreviewCover {
			v.AlbumArtworkURL = ""
		}

		if !hasMetadata && (v.AlbumURL != "" || v.ReleaseDate != "" || v.Year > 0 || len(v.Genres) > 0 || len(v.Colors) > 0) {
			if combined.AlbumURL == "" {
				combined.AlbumURL = v.AlbumURL
			}
			if combined.ReleaseDate == "" {
				combined.ReleaseDate = v.ReleaseDate
			}
			if combined.Year == 0 {
				combined.Year = v.Year
			}
			if len(combined.Genres) == 0 {
				combined.Genres = v.Genres
			}
			if len(combined.Colors) == 0 {
				combined.Colors = v.Colors
			}
			if combined.Provider == "" {
				combined.Provider = id
			}
			hasMetadata = true
		}

		if !hasArtwork && (v.AlbumArtworkURL != "" || v.ArtistArtworkURL != "" || v.ArtistLogoURL != "") {
			motionURL, motionFallback, motionStatus := combined.MotionURL, combined.MotionFallbackURL, combined.MotionStatus
			combined = v
			combined.Provider = id
			if motionURL != "" {
				combined.MotionURL = motionURL
				combined.MotionFallbackURL = motionFallback
				combined.MotionStatus = motionStatus
			}
			hasArtwork = true
		}

		if !hasMotion && v.MotionURL != "" {
			if !hasArtwork {
				combined.Provider = id
			}
			combined.MotionURL = v.MotionURL
			combined.MotionFallbackURL = v.MotionFallbackURL
			combined.MotionStatus = v.MotionStatus
			hasMotion = true
		}

		if q.ArtistOnly && hasArtwork {
			break
		}
		if !q.ArtistOnly && hasMotion && (preservePreviewCover || hasArtwork) {
			break
		}
	}

	if hasArtwork || hasMotion || hasMetadata {
		combined.Status = "ok"
		// Never cache a motion-less result when an enabled provider failed transiently
		// (e.g. cold JWT/token timeout), so the next lookup can resolve animated artwork.
		if ctx.Err() == nil && (hasMotion || !hasTransientFailure) {
			s.mu.Lock()
			s.cache[key] = resultCache{result: combined, expires: time.Now().Add(artworkCacheTTL)}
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

func publicHost(host string) bool {
	host = strings.TrimSuffix(strings.ToLower(host), ".")
	if host == "" || host == "localhost" || strings.HasSuffix(host, ".localhost") || strings.HasSuffix(host, ".local") {
		return false
	}
	if ip := net.ParseIP(host); ip != nil {
		return !ip.IsPrivate() && !ip.IsLoopback() && !ip.IsLinkLocalUnicast() && !ip.IsUnspecified()
	}
	return true
}

func isLoopback(host string) bool {
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

var ErrNotConfigured = errors.New("provider requires configuration")
