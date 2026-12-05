package artwork

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode"
)

const (
	tidalSearchURL  = "https://api.tidal.com/v1/search"
	tidalEmbedToken = "vNVdglQOjFJJGG2U"
	tidalBodyLimit  = 4 << 20
	canvasUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

var (
	noiseTitleSuffixRe = regexp.MustCompile(`(?i)\s*[\(\[]\s*(?:official\s+)?(?:music\s+|lyric\s+|audio\s+)?(?:video|audio|mv|m/v|visualizer|lyrics?)\s*[\)\]]\s*$`)
	featClauseRe       = regexp.MustCompile(`(?i)\s*[\(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s+[^\)\]]+[\)\]]`)
)

// cleanTrackTitle strips common YouTube noise tags like "(Official Audio)" or
// "[Official Music Video]" so external catalog searches match accurately.
func cleanTrackTitle(raw string) string {
	s := strings.TrimSpace(raw)
	for {
		next := strings.TrimSpace(noiseTitleSuffixRe.ReplaceAllString(s, ""))
		if next == s || next == "" {
			break
		}
		s = next
	}
	return s
}

func stripFeaturedTag(raw string) string {
	return strings.TrimSpace(featClauseRe.ReplaceAllString(raw, ""))
}

// TidalCanvas resolves square looping album video covers via Tidal's public
// embed search API without requiring a user account.
type TidalCanvas struct {
	HTTP           *http.Client
	BaseURL        string
	CountryCode    string
	Token          string
	AllowLocalHTTP bool // loopback-only test fixture support
}

func NewTidalCanvas() *TidalCanvas {
	return &TidalCanvas{
		HTTP:        &http.Client{Timeout: 8 * time.Second},
		BaseURL:     tidalSearchURL,
		CountryCode: "US",
		Token:       tidalEmbedToken,
	}
}

func (p *TidalCanvas) ID() string { return "tidal" }

func (p *TidalCanvas) Lookup(ctx context.Context, q Query) (Result, error) {
	if q.ArtistOnly {
		return Result{}, errors.New("tidal canvas does not support artist-only lookup")
	}
	title := cleanTrackTitle(q.Title)
	artist := strings.TrimSpace(q.Artist)
	album := strings.TrimSpace(q.Album)
	if title == "" {
		if album != "" && artist != "" {
			return p.searchAlbum(ctx, album, artist)
		}
		return Result{}, errors.New("tidal canvas requires title and artist")
	}
	if artist == "" {
		return Result{}, errors.New("tidal canvas requires title and artist")
	}
	return p.searchTrack(ctx, title, artist, album)
}

func (p *TidalCanvas) searchTrack(ctx context.Context, title, artist, album string) (Result, error) {
	queries := []string{}
	if album != "" {
		queries = append(queries, album+" "+artist+" "+title)
	}
	queries = append(queries, artist+" "+title)

	var lastErr error
	for _, query := range queries {
		res, err := p.searchTrackQuery(ctx, query, title, artist, album)
		if err == nil {
			return res, nil
		}
		lastErr = err
	}
	if lastErr != nil {
		return Result{}, lastErr
	}
	return Result{}, errors.New("tidal canvas video cover not found")
}

func (p *TidalCanvas) searchTrackQuery(ctx context.Context, query, title, artist, album string) (Result, error) {
	body, err := p.search(ctx, query, "TRACKS")
	if err != nil {
		return Result{}, err
	}
	var payload struct {
		Tracks struct {
			Items []struct {
				Title   string `json:"title"`
				Artists []struct {
					Name string `json:"name"`
				} `json:"artists"`
				Album struct {
					Title      string `json:"title"`
					VideoCover string `json:"videoCover"`
				} `json:"album"`
			} `json:"items"`
		} `json:"tracks"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return Result{}, fmt.Errorf("decode tidal track search: %w", err)
	}
	wantAlbum := normalizeCanvasText(album)
	var fallbackURL string
	for _, item := range payload.Tracks.Items {
		if strings.TrimSpace(item.Title) == "" || strings.TrimSpace(item.Album.VideoCover) == "" {
			continue
		}
		artists := make([]string, 0, len(item.Artists))
		for _, a := range item.Artists {
			if strings.TrimSpace(a.Name) != "" {
				artists = append(artists, a.Name)
			}
		}
		if !matchCanvasTrackAndArtists(item.Title, artists, title, artist) {
			continue
		}
		videoURL, ok := tidalCoverURL(item.Album.VideoCover)
		if !ok {
			continue
		}
		if wantAlbum != "" && normalizeCanvasText(item.Album.Title) == wantAlbum {
			return Result{Provider: p.ID(), MotionURL: videoURL, MotionStatus: "available", Status: "ok"}, nil
		}
		if fallbackURL == "" {
			fallbackURL = videoURL
		}
	}
	if fallbackURL != "" {
		return Result{Provider: p.ID(), MotionURL: fallbackURL, MotionStatus: "available", Status: "ok"}, nil
	}
	return Result{}, errors.New("tidal canvas video cover not found")
}

func (p *TidalCanvas) searchAlbum(ctx context.Context, album, artist string) (Result, error) {
	body, err := p.search(ctx, album+" "+artist, "ALBUMS")
	if err != nil {
		return Result{}, err
	}
	var payload struct {
		Albums struct {
			Items []struct {
				Title      string `json:"title"`
				VideoCover string `json:"videoCover"`
				Artists    []struct {
					Name string `json:"name"`
				} `json:"artists"`
			} `json:"items"`
		} `json:"albums"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return Result{}, fmt.Errorf("decode tidal album search: %w", err)
	}
	for _, record := range payload.Albums.Items {
		if strings.TrimSpace(record.Title) == "" || strings.TrimSpace(record.VideoCover) == "" {
			continue
		}
		artists := make([]string, 0, len(record.Artists))
		for _, a := range record.Artists {
			if strings.TrimSpace(a.Name) != "" {
				artists = append(artists, a.Name)
			}
		}
		if !matchCanvasTrackAndArtists(record.Title, artists, album, artist) {
			continue
		}
		videoURL, ok := tidalCoverURL(record.VideoCover)
		if !ok {
			continue
		}
		return Result{Provider: p.ID(), MotionURL: videoURL, MotionStatus: "available", Status: "ok"}, nil
	}
	return Result{}, errors.New("tidal album video cover not found")
}

func (p *TidalCanvas) search(ctx context.Context, query, types string) ([]byte, error) {
	base := strings.TrimSpace(p.BaseURL)
	if base == "" {
		base = tidalSearchURL
	}
	if err := validateProviderURL(base, p.AllowLocalHTTP); err != nil {
		return nil, fmt.Errorf("tidal search URL: %w", err)
	}
	u, err := url.Parse(base)
	if err != nil {
		return nil, err
	}
	cc := strings.ToUpper(strings.TrimSpace(p.CountryCode))
	if len(cc) != 2 {
		cc = "US"
	}
	token := strings.TrimSpace(p.Token)
	if token == "" {
		token = tidalEmbedToken
	}
	params := u.Query()
	params.Set("query", query)
	params.Set("limit", "10")
	params.Set("types", types)
	params.Set("countryCode", cc)
	u.RawQuery = params.Encode()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-Tidal-Token", token)
	req.Header.Set("User-Agent", canvasUserAgent)
	req.Header.Set("Accept", "application/json")

	resp, err := p.client().Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("tidal search HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, tidalBodyLimit+1))
	if err != nil {
		return nil, err
	}
	if len(body) > tidalBodyLimit {
		return nil, errors.New("tidal search response exceeds size limit")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return body, nil
}

func (p *TidalCanvas) client() *http.Client {
	return boundedProviderClient(p.HTTP, p.AllowLocalHTTP)
}

func tidalCoverURL(id string) (string, bool) {
	id = strings.TrimSpace(id)
	parts := strings.Split(id, "-")
	if len(parts) != 5 {
		return "", false
	}
	for _, part := range parts {
		if len(part) == 0 || len(part) > 32 {
			return "", false
		}
		for _, r := range part {
			if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F')) {
				return "", false
			}
		}
	}
	raw := "https://resources.tidal.com/videos/" + strings.Join(parts, "/") + "/1280x1280.mp4"
	if !matchURL(raw, "resources.tidal.com") {
		return "", false
	}
	return raw, true
}

func validateProviderURL(raw string, allowLocalHTTP bool) error {
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || u.Hostname() == "" {
		return errors.New("invalid URL")
	}
	if u.Scheme == "https" && publicHost(u.Hostname()) {
		return nil
	}
	if allowLocalHTTP && u.Scheme == "http" && isLoopback(u.Hostname()) {
		return nil
	}
	return errors.New("URL must use HTTPS and a public host")
}

func boundedProviderClient(base *http.Client, allowLocalHTTP bool) *http.Client {
	c := &http.Client{Timeout: 8 * time.Second}
	if base != nil {
		cp := *base
		c = &cp
		if c.Timeout == 0 {
			c.Timeout = 8 * time.Second
		}
	}
	prior := c.CheckRedirect
	c.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if len(via) >= 5 {
			return errors.New("too many redirects")
		}
		if err := validateProviderURL(req.URL.String(), allowLocalHTTP); err != nil {
			return fmt.Errorf("unsafe redirect: %w", err)
		}
		if prior != nil {
			return prior(req, via)
		}
		return nil
	}
	return c
}

var canvasArtistSeparators = regexp.MustCompile(`(?i)(?:\s*,\s*|\s*&\s*|\s+×\s+|\s+x\s+|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bwith\b)`)

func matchCanvasTrackAndArtists(gotName string, gotArtists []string, wantName, wantArtist string) bool {
	gn := normalizeCanvasText(gotName)
	wn := normalizeCanvasText(wantName)
	if gn == "" || wn == "" {
		return false
	}
	if gn != wn {
		gnBase := normalizeCanvasText(stripFeaturedTag(gotName))
		wnBase := normalizeCanvasText(stripFeaturedTag(wantName))
		if gnBase == "" || wnBase == "" || gnBase != wnBase {
			return false
		}
	}
	wanted := splitCanvasArtists(wantArtist)
	if len(wanted) == 0 {
		return false
	}
	credited := make([]string, 0, len(gotArtists))
	for _, a := range gotArtists {
		if n := normalizeCanvasText(a); n != "" {
			credited = append(credited, n)
		}
		for _, part := range splitCanvasArtists(a) {
			credited = append(credited, part)
		}
	}
	if len(credited) == 0 {
		return false
	}
	for _, want := range wanted {
		found := false
		for _, got := range credited {
			if got == want {
				found = true
				break
			}
		}
		if !found {
			return false
		}
	}
	return true
}

func splitCanvasArtists(raw string) []string {
	parts := canvasArtistSeparators.Split(raw, -1)
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if n := normalizeCanvasText(part); n != "" {
			out = append(out, n)
		}
	}
	return out
}

func normalizeCanvasText(value string) string {
	var b strings.Builder
	lastSpace := true
	for _, r := range strings.ToLower(strings.TrimSpace(value)) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		r = foldLatinDiacritic(r)
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
			b.WriteRune(r)
			lastSpace = false
		} else if !lastSpace {
			b.WriteByte(' ')
			lastSpace = true
		}
	}
	return strings.TrimSpace(b.String())
}

func foldLatinDiacritic(r rune) rune {
	switch r {
	case 'à', 'á', 'â', 'ã', 'ä', 'å', 'ā', 'ă', 'ą':
		return 'a'
	case 'ç', 'ć', 'ĉ', 'ċ', 'č':
		return 'c'
	case 'ď', 'đ':
		return 'd'
	case 'è', 'é', 'ê', 'ë', 'ē', 'ĕ', 'ė', 'ę', 'ě':
		return 'e'
	case 'ĝ', 'ğ', 'ġ', 'ģ':
		return 'g'
	case 'ĥ', 'ħ':
		return 'h'
	case 'ì', 'í', 'î', 'ï', 'ĩ', 'ī', 'ĭ', 'į', 'ı':
		return 'i'
	case 'ĵ':
		return 'j'
	case 'ķ':
		return 'k'
	case 'ĺ', 'ļ', 'ľ', 'ŀ', 'ł':
		return 'l'
	case 'ñ', 'ń', 'ņ', 'ň':
		return 'n'
	case 'ò', 'ó', 'ô', 'õ', 'ö', 'ø', 'ō', 'ŏ', 'ő':
		return 'o'
	case 'ŕ', 'ŗ', 'ř':
		return 'r'
	case 'ś', 'ŝ', 'ş', 'š':
		return 's'
	case 'ţ', 'ť', 'ŧ':
		return 't'
	case 'ù', 'ú', 'û', 'ü', 'ũ', 'ū', 'ŭ', 'ů', 'ű', 'ų':
		return 'u'
	case 'ŵ':
		return 'w'
	case 'ý', 'ÿ', 'ŷ':
		return 'y'
	case 'ź', 'ż', 'ž':
		return 'z'
	default:
		return r
	}
}
