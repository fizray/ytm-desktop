package lyrics

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"math/rand/v2"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strconv"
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
	gen       uint64
	mu        sync.Mutex
	cache     map[string]Document
}

func cloneConfig(c Config) Config {
	if c.Timeout <= 0 {
		c.Timeout = 5 * time.Second
	}
	if len(c.Priority) > 0 {
		c.Priority = append([]string(nil), c.Priority...)
	}
	if len(c.Disabled) > 0 {
		disabled := make(map[string]bool, len(c.Disabled))
		for k, v := range c.Disabled {
			disabled[k] = v
		}
		c.Disabled = disabled
	}
	return c
}

func New(providers []Provider, cfg Config) *Service {
	cfg = cloneConfig(cfg)
	m := map[string]Provider{}
	for _, p := range providers {
		m[p.ID()] = p
	}
	return &Service{providers: m, cfg: cfg, cache: map[string]Document{}}
}

func (s *Service) Configure(c Config) {
	c = cloneConfig(c)
	s.mu.Lock()
	s.gen++
	s.cfg = c
	s.cache = map[string]Document{}
	s.mu.Unlock()
}

func documentTimingRank(d Document) int {
	if len(d.Lines) == 0 {
		return 0
	}
	for _, line := range d.Lines {
		if len(line.Words) > 0 {
			return 2
		}
	}
	return 1
}

func cloneDocument(d Document) Document {
	if len(d.Lines) > 0 {
		lines := make([]Line, len(d.Lines))
		for i, line := range d.Lines {
			if len(line.Words) > 0 {
				words := make([]Word, len(line.Words))
				copy(words, line.Words)
				line.Words = words
			}
			lines[i] = line
		}
		d.Lines = lines
	}
	return d
}

func (s *Service) cacheResult(selected string, gen uint64, key string, d Document) {
	if selected != "" {
		return
	}
	cached := cloneDocument(d)
	s.mu.Lock()
	if s.gen == gen {
		s.cache[key] = cached
	}
	s.mu.Unlock()
}

func (s *Service) Lookup(ctx context.Context, t Track, selected string) (Document, []Status, error) {
	s.mu.Lock()
	cfg := s.cfg
	gen := s.gen
	key := fmt.Sprintf("%s\x00%s\x00%s\x00%s\x00%d", t.ID, t.Title, t.Artist, t.Album, t.Duration)
	if selected == "" {
		if d, ok := s.cache[key]; ok {
			s.mu.Unlock()
			return cloneDocument(d), []Status{{Provider: d.Provider, Enabled: true, State: "cached"}}, nil
		}
	}
	s.mu.Unlock()
	order := cfg.Priority
	if selected != "" {
		order = []string{selected}
	}
	statuses := []Status{}
	var bestFallback *Document
	bestRank := -1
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
		d = cloneDocument(d)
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
		if cfg.PreferWords && selected == "" {
			rank := documentTimingRank(d)
			if rank < 2 {
				if bestFallback == nil || rank > bestRank {
					cp := d
					bestFallback = &cp
					bestRank = rank
				}
				continue
			}
		}
		s.cacheResult(selected, gen, key, d)
		return d, statuses, nil
	}
	if bestFallback != nil {
		d := *bestFallback
		s.cacheResult(selected, gen, key, d)
		return d, statuses, nil
	}
	return Document{}, statuses, errors.New("lyrics unavailable")
}

const (
	defaultLRCLIBUserAgent = "ytmd/1.0"
	lrclibMaxRetryWait     = 10 * time.Second
	lrclibResponseLimit    = 2 << 20
)

var lrclibBackoff = struct {
	mu    sync.Mutex
	until map[string]time.Time
}{
	until: map[string]time.Time{},
}

func getLRCLIBBackoff(base string) time.Time {
	lrclibBackoff.mu.Lock()
	defer lrclibBackoff.mu.Unlock()
	return lrclibBackoff.until[base]
}

func setLRCLIBBackoff(base string, until, now time.Time) {
	lrclibBackoff.mu.Lock()
	defer lrclibBackoff.mu.Unlock()
	if len(lrclibBackoff.until) > 32 {
		for k, v := range lrclibBackoff.until {
			if !v.After(now) {
				delete(lrclibBackoff.until, k)
			}
		}
	}
	if existing, ok := lrclibBackoff.until[base]; !ok || until.After(existing) {
		lrclibBackoff.until[base] = until
	}
}

type LRCLIB struct {
	HTTP      *http.Client
	BaseURL   string
	UserAgent string

	now    func() time.Time
	sleep  func(context.Context, time.Duration) error
	jitter func(time.Duration) time.Duration
}

func (p LRCLIB) nowTime() time.Time {
	if p.now != nil {
		return p.now()
	}
	return time.Now()
}

func (p LRCLIB) sleepWait(ctx context.Context, d time.Duration) error {
	if d <= 0 {
		return nil
	}
	if p.sleep != nil {
		return p.sleep(ctx, d)
	}
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
}

func (p LRCLIB) jitterDelay(base time.Duration) time.Duration {
	if base <= 0 {
		return 0
	}
	if p.jitter != nil {
		return p.jitter(base)
	}
	maxJitter := int64(float64(base) * 0.30)
	if maxJitter <= 0 {
		return 0
	}
	return time.Duration(rand.Int64N(maxJitter + 1))
}

func parseRetryAfter(header string, now time.Time, fallback time.Duration) time.Duration {
	raw := strings.TrimSpace(header)
	if raw == "" {
		return fallback
	}
	if secs, err := strconv.Atoi(raw); err == nil {
		if secs <= 0 {
			return 0
		}
		return time.Duration(secs) * time.Second
	}
	if when, err := http.ParseTime(raw); err == nil {
		d := when.Sub(now)
		if d <= 0 {
			return 0
		}
		return d
	}
	return fallback
}

func canWaitWithinBudget(ctx context.Context, now time.Time, wait time.Duration) bool {
	if wait <= 0 {
		return true
	}
	if wait > lrclibMaxRetryWait {
		return false
	}
	if deadline, ok := ctx.Deadline(); ok && now.Add(wait).After(deadline) {
		return false
	}
	return true
}

func (p LRCLIB) ID() string { return "lrclib" }
func (p LRCLIB) Lookup(ctx context.Context, t Track) (Document, error) {
	base := strings.TrimRight(p.BaseURL, "/")
	if base == "" {
		base = "https://lrclib.net"
	}
	client := p.HTTP
	if client == nil {
		client = &http.Client{}
	}
	ua := strings.TrimSpace(p.UserAgent)
	if ua == "" {
		ua = defaultLRCLIBUserAgent
	}

	if until := getLRCLIBBackoff(base); !until.IsZero() {
		now := p.nowTime()
		if remaining := until.Sub(now); remaining > 0 {
			if !canWaitWithinBudget(ctx, now, remaining) {
				return Document{}, fmt.Errorf("LRCLIB rate limited, retry after %s", remaining.Round(time.Second))
			}
			if err := p.sleepWait(ctx, remaining); err != nil {
				return Document{}, err
			}
		}
	}

	u, err := url.Parse(base + "/api/get")
	if err != nil {
		return Document{}, err
	}
	q := u.Query()
	q.Set("track_name", t.Title)
	q.Set("artist_name", t.Artist)
	if t.Album != "" {
		q.Set("album_name", t.Album)
	}
	if t.Duration > 0 {
		secs := int(math.Round(t.Duration.Seconds()))
		if secs >= 1 && secs <= 3600 {
			q.Set("duration", strconv.Itoa(secs))
		}
	}
	u.RawQuery = q.Encode()
	endpoint := u.String()

	var res *http.Response
	for attempt := 0; attempt < 2; attempt++ {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
		if err != nil {
			return Document{}, err
		}
		req.Header.Set("User-Agent", ua)
		req.Header.Set("Accept", "application/json")
		res, err = client.Do(req)
		if err != nil {
			return Document{}, err
		}
		if res.StatusCode == http.StatusTooManyRequests || res.StatusCode == http.StatusServiceUnavailable {
			fallback := time.Second
			if res.StatusCode == http.StatusTooManyRequests {
				fallback = 5 * time.Second
			}
			now := p.nowTime()
			baseDelay := parseRetryAfter(res.Header.Get("Retry-After"), now, fallback)
			wait := baseDelay + p.jitterDelay(baseDelay)
			if wait > 0 {
				setLRCLIBBackoff(base, now.Add(wait), now)
			}
			statusCode := res.StatusCode
			_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
			res.Body.Close()
			if attempt == 0 && canWaitWithinBudget(ctx, now, wait) {
				if err := p.sleepWait(ctx, wait); err != nil {
					return Document{}, err
				}
				continue
			}
			return Document{}, fmt.Errorf("LRCLIB HTTP %d (retry after %s)", statusCode, wait.Round(time.Second))
		}
		break
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusNotFound {
		return Document{}, errors.New("lyrics not found")
	}
	if res.StatusCode != http.StatusOK {
		return Document{}, fmt.Errorf("LRCLIB HTTP %d", res.StatusCode)
	}
	var body struct {
		Instrumental bool   `json:"instrumental"`
		HasWordSync  bool   `json:"hasWordSync"`
		Plain        string `json:"plainLyrics"`
		Synced       string `json:"syncedLyrics"`
		Lyricsfile   string `json:"lyricsfile"`
	}
	if err = json.NewDecoder(io.LimitReader(res.Body, lrclibResponseLimit)).Decode(&body); err != nil {
		return Document{}, err
	}
	lrcLines := ParseLRC(body.Synced)
	var lfLines []Line
	if body.Lyricsfile != "" {
		lfLines = ParseLyricsfile(body.Lyricsfile)
	}
	var lines []Line
	switch {
	case body.HasWordSync && documentTimingRank(Document{Lines: lfLines}) == 2:
		lines = lfLines
	case len(lrcLines) > 0:
		lines = lrcLines
	case len(lfLines) > 0:
		lines = lfLines
	}
	plain := body.Plain
	if plain == "" && len(lines) > 0 {
		for _, l := range lines {
			plain += l.Text + "\n"
		}
	}
	if strings.TrimSpace(plain) == "" {
		if body.Instrumental {
			return Document{}, errors.New("LRCLIB track is instrumental")
		}
		return Document{}, errors.New("LRCLIB returned no lyrics")
	}
	return Document{Provider: p.ID(), Lines: lines, Plain: strings.TrimSpace(plain)}, nil
}

func validWordTimings(words []Word) bool {
	for i, w := range words {
		if w.Start < 0 || (i > 0 && w.Start < words[i-1].Start) {
			return false
		}
	}
	return true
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
		if len(line.Words) > 0 && !validWordTimings(line.Words) {
			line.Words = nil
		}
		line.Text = strings.TrimSpace(wordStamp.ReplaceAllString(text, ""))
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
