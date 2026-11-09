package artwork

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
	"unicode"
)

const (
	communityManifestURL = "https://vivimusicanvas.mkmdevilmi.workers.dev/canvas.json"
	communityCacheTTL    = 30 * time.Minute
	communityBodyLimit   = 1 << 20
	communityEntryLimit  = 2000
)

type communityEntry struct {
	Song   string `json:"song"`
	Artist string `json:"artist"`
	Album  string `json:"album"`
	URL    string `json:"url"`
}

type communityCache struct {
	entries []communityEntry
	expires time.Time
}

// CommunityCanvas reads the public community manifest and exposes validated
// clips as motion artwork. It deliberately does not return catalog artwork.
type CommunityCanvas struct {
	HTTP           *http.Client
	BaseURL        string
	AllowLocalHTTP bool // loopback-only test fixture support

	mu       sync.Mutex
	manifest communityCache
	verified map[string]time.Time
}

func NewCommunityCanvas() *CommunityCanvas {
	return &CommunityCanvas{BaseURL: communityManifestURL, HTTP: &http.Client{Timeout: 8 * time.Second}, verified: map[string]time.Time{}}
}

func (p *CommunityCanvas) ID() string { return "community" }

func (p *CommunityCanvas) Lookup(ctx context.Context, q Query) (Result, error) {
	if strings.TrimSpace(q.Title) == "" || strings.TrimSpace(q.Artist) == "" {
		return Result{}, errors.New("community canvas requires an exact title and artist")
	}
	entries, err := p.entries(ctx)
	if err != nil {
		return Result{}, err
	}
	for _, entry := range entries {
		if communityCanon(entry.Song) != communityCanon(q.Title) || communityCanon(entry.Artist) != communityCanon(q.Artist) {
			continue
		}
		if q.Album != "" && entry.Album != "" && communityCanon(entry.Album) != communityCanon(q.Album) {
			continue
		}
		if err := p.verifyClip(ctx, entry.URL); err != nil {
			continue
		}
		return Result{MotionURL: entry.URL, MotionStatus: "available", Status: "ok"}, nil
	}
	return Result{}, errors.New("community canvas exact match not found")
}

func (p *CommunityCanvas) entries(ctx context.Context) ([]communityEntry, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if time.Now().Before(p.manifest.expires) {
		return p.manifest.entries, nil
	}
	base := p.BaseURL
	if base == "" {
		base = communityManifestURL
	}
	if err := p.validateURL(base); err != nil {
		return nil, fmt.Errorf("community canvas manifest URL: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base, nil)
	if err != nil {
		return nil, err
	}
	resp, err := p.client().Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("community canvas manifest HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, communityBodyLimit+1))
	if err != nil {
		return nil, err
	}
	if len(body) > communityBodyLimit {
		return nil, errors.New("community canvas manifest exceeds size limit")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	parsed, err := p.parseManifest(body)
	if err != nil {
		return nil, err
	}
	p.manifest = communityCache{entries: parsed, expires: time.Now().Add(communityCacheTTL)}
	return p.manifest.entries, nil
}

func (p *CommunityCanvas) parseManifest(body []byte) ([]communityEntry, error) {
	if len(body) > communityBodyLimit {
		return nil, errors.New("community canvas manifest exceeds size limit")
	}
	var items []communityEntry
	if err := json.Unmarshal(body, &items); err != nil {
		var wrapped struct {
			Items []communityEntry `json:"items"`
		}
		if wrappedErr := json.Unmarshal(body, &wrapped); wrappedErr != nil {
			return nil, fmt.Errorf("decode community canvas manifest: %w", err)
		}
		items = wrapped.Items
	}
	if len(items) > communityEntryLimit {
		return nil, errors.New("community canvas manifest has too many entries")
	}
	valid := make([]communityEntry, 0, len(items))
	for _, item := range items {
		if strings.TrimSpace(item.Song) == "" || strings.TrimSpace(item.Artist) == "" || communityCanon(item.Song) == "" || communityCanon(item.Artist) == "" || len(item.Song) > 300 || len(item.Artist) > 300 || len(item.Album) > 300 {
			continue
		}
		if p.validateURL(item.URL) != nil {
			continue
		}
		valid = append(valid, item)
	}
	return valid, nil
}

func (p *CommunityCanvas) verifyClip(ctx context.Context, raw string) error {
	if err := p.validateURL(raw); err != nil {
		return err
	}
	p.mu.Lock()
	if until := p.verified[raw]; time.Now().Before(until) {
		p.mu.Unlock()
		return nil
	}
	p.mu.Unlock()
	req, err := http.NewRequestWithContext(ctx, http.MethodHead, raw, nil)
	if err != nil {
		return err
	}
	resp, err := p.client().Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if err := ctx.Err(); err != nil {
		return err
	}
	contentType := strings.ToLower(strings.TrimSpace(strings.Split(resp.Header.Get("Content-Type"), ";")[0]))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 || !strings.HasPrefix(contentType, "video/") {
		return fmt.Errorf("community canvas clip is not a successful video response (HTTP %d, %q)", resp.StatusCode, contentType)
	}
	p.mu.Lock()
	if p.verified == nil {
		p.verified = map[string]time.Time{}
	}
	p.verified[raw] = time.Now().Add(communityCacheTTL)
	p.mu.Unlock()
	return nil
}

func (p *CommunityCanvas) validateURL(raw string) error {
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || u.Hostname() == "" {
		return errors.New("invalid URL")
	}
	if u.Scheme == "https" && publicHost(u.Hostname()) {
		return nil
	}
	if p.AllowLocalHTTP && u.Scheme == "http" && isLoopback(u.Hostname()) {
		return nil
	}
	return errors.New("URL must use HTTPS and a public host")
}

func (p *CommunityCanvas) client() *http.Client {
	base := p.HTTP
	if base == nil {
		base = &http.Client{Timeout: 8 * time.Second}
	}
	c := *base
	prior := c.CheckRedirect
	c.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if len(via) >= 5 {
			return errors.New("too many redirects")
		}
		if err := p.validateURL(req.URL.String()); err != nil {
			return fmt.Errorf("unsafe redirect: %w", err)
		}
		if prior != nil {
			return prior(req, via)
		}
		return nil
	}
	return &c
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

func communityCanon(value string) string {
	var out strings.Builder
	for _, r := range strings.ToLower(strings.TrimSpace(value)) {
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
			out.WriteRune(r)
		}
	}
	return out.String()
}
