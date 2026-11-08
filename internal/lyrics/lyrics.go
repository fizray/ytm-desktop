package lyrics

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

type Track struct {
	ID, Title, Artist, Album string
	Duration                 time.Duration
}
type Word struct {
	Text  string        `json:"text"`
	Start time.Duration `json:"start"`
}
type Line struct {
	Start time.Duration `json:"start"`
	Text  string        `json:"text"`
	Words []Word        `json:"words,omitempty"`
}
type Document struct {
	Track       Track  `json:"track"`
	Provider    string `json:"provider"`
	Lines       []Line `json:"lines"`
	Plain       string `json:"plain"`
	Translation string `json:"translation,omitempty"`
	Romanized   string `json:"romanized,omitempty"`
}
type Status struct {
	Provider string `json:"provider"`
	Enabled  bool   `json:"enabled"`
	State    string `json:"state"`
	Error    string `json:"error,omitempty"`
}
type Provider interface {
	ID() string
	Lookup(context.Context, Track) (Document, error)
}
type Config struct {
	Priority    []string
	Disabled    map[string]bool
	Timeout     time.Duration
	PreferWords bool
	Offset      time.Duration
}
type Service struct {
	providers map[string]Provider
	cfg       Config
	mu        sync.Mutex
	cache     map[string]Document
}

func New(providers []Provider, cfg Config) *Service {
	if cfg.Timeout <= 0 {
		cfg.Timeout = 5 * time.Second
	}
	m := map[string]Provider{}
	for _, p := range providers {
		m[p.ID()] = p
	}
	return &Service{providers: m, cfg: cfg, cache: map[string]Document{}}
}
func (s *Service) Configure(c Config) {
	if c.Timeout <= 0 {
		c.Timeout = 5 * time.Second
	}
	s.mu.Lock()
	s.cfg = c
	s.cache = map[string]Document{}
	s.mu.Unlock()
}
func (s *Service) Lookup(ctx context.Context, t Track, selected string) (Document, []Status, error) {
	s.mu.Lock()
	cfg := s.cfg
	key := fmt.Sprintf("%s\x00%s\x00%s\x00%s\x00%d", t.ID, t.Title, t.Artist, t.Album, t.Duration)
	if selected == "" {
		if d, ok := s.cache[key]; ok {
			s.mu.Unlock()
			return d, []Status{{Provider: d.Provider, Enabled: true, State: "cached"}}, nil
		}
	}
	s.mu.Unlock()
	order := cfg.Priority
	if selected != "" {
		order = []string{selected}
	}
	statuses := []Status{}
	var plainFallback *Document
	for _, id := range order {
		p, ok := s.providers[id]
		if !ok {
			statuses = append(statuses, Status{Provider: id, Enabled: !cfg.Disabled[id], State: "unavailable"})
			continue
		}
		if cfg.Disabled[id] && selected != id {
			statuses = append(statuses, Status{Provider: id, State: "disabled"})
			continue
		}
		child, cancel := context.WithTimeout(ctx, cfg.Timeout)
		d, err := p.Lookup(child, t)
		cancel()
		if err != nil {
			state := "failed"
			if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				state = "timeout"
			}
			statuses = append(statuses, Status{Provider: id, Enabled: true, State: state, Error: err.Error()})
			continue
		}
		d.Track = t
		d.Provider = id
		statuses = append(statuses, Status{Provider: id, Enabled: true, State: "ok"})
		for i := range d.Lines {
			d.Lines[i].Start += cfg.Offset
			if d.Lines[i].Start < 0 {
				d.Lines[i].Start = 0
			}
			for j := range d.Lines[i].Words {
				d.Lines[i].Words[j].Start += cfg.Offset
				if d.Lines[i].Words[j].Start < 0 {
					d.Lines[i].Words[j].Start = 0
				}
			}
		}
		if cfg.PreferWords && len(d.Lines) > 0 {
			hasWords := false
			for _, line := range d.Lines {
				if len(line.Words) > 0 {
					hasWords = true
					break
				}
			}
			if !hasWords {
				cp := d
				plainFallback = &cp
				continue
			}
		}
		s.mu.Lock()
		s.cache[key] = d
		s.mu.Unlock()
		return d, statuses, nil
	}
	if plainFallback != nil {
		d := *plainFallback
		s.mu.Lock()
		s.cache[key] = d
		s.mu.Unlock()
		return d, statuses, nil
	}
	return Document{}, statuses, errors.New("lyrics unavailable")
}

type LRCLIB struct {
	HTTP    *http.Client
	BaseURL string
}

func (p LRCLIB) ID() string { return "lrclib" }
func (p LRCLIB) Lookup(ctx context.Context, t Track) (Document, error) {
	base := p.BaseURL
	if base == "" {
		base = "https://lrclib.net"
	}
	client := p.HTTP
	if client == nil {
		client = &http.Client{}
	}
	u, _ := url.Parse(strings.TrimRight(base, "/") + "/api/get")
	q := u.Query()
	q.Set("track_name", t.Title)
	q.Set("artist_name", t.Artist)
	if t.Album != "" {
		q.Set("album_name", t.Album)
	}
	if t.Duration > 0 {
		q.Set("duration", fmt.Sprintf("%.0f", t.Duration.Seconds()))
	}
	u.RawQuery = q.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return Document{}, err
	}
	res, err := client.Do(req)
	if err != nil {
		return Document{}, err
	}
	defer res.Body.Close()
	if res.StatusCode == 404 {
		return Document{}, errors.New("lyrics not found")
	}
	if res.StatusCode != 200 {
		return Document{}, fmt.Errorf("LRCLIB HTTP %d", res.StatusCode)
	}
	var body struct {
		Plain  string `json:"plainLyrics"`
		Synced string `json:"syncedLyrics"`
	}
	if err = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&body); err != nil {
		return Document{}, err
	}
	lines := ParseLRC(body.Synced)
	plain := body.Plain
	if plain == "" && len(lines) > 0 {
		for _, l := range lines {
			plain += l.Text + "\n"
		}
	}
	if plain == "" {
		return Document{}, errors.New("LRCLIB returned no lyrics")
	}
	return Document{Provider: p.ID(), Lines: lines, Plain: strings.TrimSpace(plain)}, nil
}

var stamp = regexp.MustCompile(`^\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\](.*)$`)
var wordStamp = regexp.MustCompile(`<((?:\d{1,3}):\d{2}(?:\.\d{1,3})?)>`)

func parseTime(s string) time.Duration {
	parts := strings.SplitN(s, ":", 2)
	if len(parts) != 2 {
		return 0
	}
	var m int
	var sec float64
	fmt.Sscanf(parts[0], "%d", &m)
	fmt.Sscanf(parts[1], "%f", &sec)
	return time.Duration(m)*time.Minute + time.Duration(sec*float64(time.Second))
}
func ParseLRC(input string) []Line {
	out := []Line{}
	for _, raw := range strings.Split(strings.ReplaceAll(input, "\r", ""), "\n") {
		m := stamp.FindStringSubmatch(raw)
		if m == nil {
			continue
		}
		start := parseTime(m[1] + ":" + m[2] + "." + m[3])
		text := strings.TrimSpace(m[4])
		line := Line{Start: start, Text: text}
		matches := wordStamp.FindAllStringSubmatchIndex(text, -1)
		for i, x := range matches {
			at := parseTime(text[x[2]:x[3]])
			end := len(text)
			if i+1 < len(matches) {
				end = matches[i+1][0]
			}
			word := strings.TrimSpace(text[x[1]:end])
			if word != "" {
				line.Words = append(line.Words, Word{Text: word, Start: at})
			}
		}
		line.Text = wordStamp.ReplaceAllString(text, "")
		if line.Text != "" {
			out = append(out, line)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Start < out[j].Start })
	return out
}

func ReadEmbedded(path string, maxBytes int64) (Document, error) {
	if maxBytes <= 0 || maxBytes > 16<<20 {
		maxBytes = 16 << 20
	}
	f, err := os.Open(path)
	if err != nil {
		return Document{}, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, maxBytes+1))
	if err != nil {
		return Document{}, err
	}
	if int64(len(b)) > maxBytes {
		return Document{}, errors.New("lyrics file exceeds size limit")
	}
	return ReadEmbeddedBytes(path, b)
}

func ReadEmbeddedBytes(name string, b []byte) (Document, error) {
	if len(b) > 16<<20 {
		return Document{}, errors.New("lyrics file exceeds size limit")
	}
	ext := strings.ToLower(name[strings.LastIndex(name, ".")+1:])
	if ext == "lrc" {
		return Document{Provider: "embedded", Lines: ParseLRC(string(b)), Plain: strings.TrimSpace(string(b))}, nil
	}
	if ext == "txt" {
		return Document{Provider: "embedded", Plain: strings.TrimSpace(string(b))}, nil
	}
	if ext == "mp3" || strings.HasPrefix(string(b), "ID3") {
		return ParseID3Lyrics(b)
	}
	return Document{}, errors.New("supported embedded formats: .mp3, .lrc and .txt")
}

// PlainProvider adapts a caller-supplied YouTube Music lyric fetcher without coupling this package to session internals.
type PlainProvider struct {
	Fetch func(context.Context, Track) (string, error)
}

func (PlainProvider) ID() string { return "youtube-music" }
func (p PlainProvider) Lookup(ctx context.Context, t Track) (Document, error) {
	if p.Fetch == nil {
		return Document{}, errors.New("YouTube Music lyric adapter is not connected")
	}
	v, e := p.Fetch(ctx, t)
	if e != nil {
		return Document{}, e
	}
	v = strings.TrimSpace(v)
	if v == "" {
		return Document{}, errors.New("plain lyrics unavailable")
	}
	return Document{Provider: p.ID(), Plain: v}, nil
}
