package artwork

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

type GenreResult struct {
	Artist   string   `json:"artist"`
	Provider string   `json:"provider"`
	Genres   []string `json:"genres"`
	Status   string   `json:"status"`
	Error    string   `json:"error,omitempty"`
}
type MusicBrainz struct {
	HTTP        *http.Client
	BaseURL     string
	UserAgent   string
	MinInterval time.Duration
	mu          sync.Mutex
	cache       map[string]genreCache
	last        time.Time
}
type genreCache struct {
	v       GenreResult
	expires time.Time
}

func NewMusicBrainz() *MusicBrainz {
	return &MusicBrainz{HTTP: &http.Client{Timeout: 7 * time.Second}, BaseURL: "https://musicbrainz.org/ws/2", UserAgent: "ytmusic-desktop/1.0 (genre lookup)", MinInterval: time.Second, cache: map[string]genreCache{}}
}
func (m *MusicBrainz) Lookup(ctx context.Context, artist string) (GenreResult, error) {
	artist = strings.TrimSpace(artist)
	if artist == "" {
		return GenreResult{}, errors.New("artist required")
	}
	key := strings.ToLower(artist)
	m.mu.Lock()
	if c, ok := m.cache[key]; ok && time.Now().Before(c.expires) {
		m.mu.Unlock()
		return c.v, nil
	}
	m.mu.Unlock()
	u := strings.TrimRight(m.BaseURL, "/") + "/artist/?query=" + url.QueryEscape(`artist:"`+artist+`"`) + "&fmt=json&limit=5"
	var search struct {
		Artists []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"artists"`
	}
	if err := m.get(ctx, u, &search); err != nil {
		return GenreResult{}, err
	}
	id := ""
	for _, a := range search.Artists {
		if strings.EqualFold(strings.TrimSpace(a.Name), artist) {
			id = a.ID
			break
		}
	}
	if id == "" {
		return GenreResult{Artist: artist, Provider: "musicbrainz", Status: "not-found"}, nil
	}
	var detail struct {
		Tags []struct {
			Name  string `json:"name"`
			Count int    `json:"count"`
		} `json:"tags"`
		Genres []struct {
			Name string `json:"name"`
		} `json:"genres"`
	}
	if err := m.get(ctx, strings.TrimRight(m.BaseURL, "/")+"/artist/"+url.PathEscape(id)+"?inc=tags+genres&fmt=json", &detail); err != nil {
		return GenreResult{}, err
	}
	seen := map[string]bool{}
	out := []string{}
	for _, g := range detail.Genres {
		if !seen[strings.ToLower(g.Name)] {
			seen[strings.ToLower(g.Name)] = true
			out = append(out, g.Name)
		}
	}
	for _, tag := range detail.Tags {
		if tag.Count < 1 {
			continue
		}
		name := strings.TrimSpace(tag.Name)
		if name != "" && !seen[strings.ToLower(name)] {
			seen[strings.ToLower(name)] = true
			out = append(out, name)
		}
	}
	result := GenreResult{Artist: artist, Provider: "musicbrainz", Genres: out, Status: "ok"}
	if len(out) == 0 {
		result.Status = "no-tags"
	}
	m.mu.Lock()
	m.cache[key] = genreCache{result, time.Now().Add(24 * time.Hour)}
	m.mu.Unlock()
	return result, nil
}
func (m *MusicBrainz) get(ctx context.Context, raw string, dest any) error {
	if m.HTTP == nil {
		m.HTTP = &http.Client{Timeout: 7 * time.Second}
	}
	interval := m.MinInterval
	if interval <= 0 {
		interval = time.Second
	}
	for {
		m.mu.Lock()
		wait := interval - time.Since(m.last)
		if wait <= 0 {
			m.last = time.Now()
			m.mu.Unlock()
			break
		}
		m.mu.Unlock()
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(wait):
		}
	}
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if e != nil {
		return e
	}
	req.Header.Set("User-Agent", m.UserAgent)
	res, e := m.HTTP.Do(req)
	if e != nil {
		return e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("MusicBrainz HTTP %d", res.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(dest)
}
