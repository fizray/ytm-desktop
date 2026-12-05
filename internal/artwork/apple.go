package artwork

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	appleDefaultBaseURL   = "https://amp-api.music.apple.com/v1/catalog"
	appleDefaultWebBase   = "https://music.apple.com"
	appleDefaultBrowseURL  = "https://music.apple.com/us/browse"
	appleTokenRetryBackoff = 15 * time.Second
	appleTokenRefreshSkew  = 60 * time.Second
	appleBundleBodyLimit  = 16 << 20
	appleAPIBodyLimit     = 4 << 20
	appleMinMatchScore    = 12
)

var (
	appleScriptPathRe = regexp.MustCompile(`/assets/index(?:-legacy)?[~-][A-Za-z0-9_-]+\.js`)
	appleJWTRe        = regexp.MustCompile(`ey[A-Za-z0-9_-]+\.ey[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+`)
	appleJWTExpRe     = regexp.MustCompile(`"exp"\s*:\s*(\d+)`)
	appleDigitOnlyRe  = regexp.MustCompile(`^\d+$`)
	appleEditionWords = []string{"deluxe", "expanded", "remastered", "remix", "version", "edit", "mix", "bonus"}
	appleCompMarkers  = []string{"playlist", "set list", "essentials", "dj mix", "mixed", "apple music", "today's hits", "session"}
)

// AppleMusic resolves animated album sleeves (`editorialVideo`), high-resolution
// artwork, metadata, and artist hero/logo assets via Apple Music's public web
// player — matching BitChord's zero-credential implementation. No Apple Music
// developer token or user account is required.
type AppleMusic struct {
	mu             sync.Mutex
	tokenMu        sync.Mutex
	HTTP           *http.Client
	BaseURL        string
	WebBaseURL     string
	WebPlayerURL   string
	Storefront     string
	AllowLocalHTTP bool // loopback-only test fixture support

	cachedToken     string
	tokenExpires    time.Time
	retryTokenAfter time.Time
	rejected        map[string]bool
}

func NewAppleMusic() *AppleMusic {
	return &AppleMusic{
		HTTP:         &http.Client{Timeout: 15 * time.Second},
		BaseURL:      appleDefaultBaseURL,
		WebBaseURL:   appleDefaultWebBase,
		WebPlayerURL: appleDefaultBrowseURL,
		Storefront:   "us",
		rejected:     map[string]bool{},
	}
}

func (p *AppleMusic) ID() string { return "apple-music" }

func (p *AppleMusic) SetStorefront(v string) {
	v = strings.ToLower(strings.TrimSpace(v))
	if len(v) != 2 {
		v = "us"
	}
	p.mu.Lock()
	p.Storefront = v
	p.mu.Unlock()
}

func (p *AppleMusic) storefront() string {
	p.mu.Lock()
	sf := strings.ToLower(strings.TrimSpace(p.Storefront))
	p.mu.Unlock()
	if len(sf) != 2 {
		return "us"
	}
	return sf
}

func (p *AppleMusic) baseURL() string {
	if s := strings.TrimRight(strings.TrimSpace(p.BaseURL), "/"); s != "" {
		return s
	}
	return appleDefaultBaseURL
}

func (p *AppleMusic) webBaseURL() string {
	if s := strings.TrimRight(strings.TrimSpace(p.WebBaseURL), "/"); s != "" {
		return s
	}
	return appleDefaultWebBase
}

func (p *AppleMusic) webPlayerURL() string {
	if s := strings.TrimSpace(p.WebPlayerURL); s != "" {
		return s
	}
	return appleDefaultBrowseURL
}

func (p *AppleMusic) Lookup(ctx context.Context, q Query) (Result, error) {
	if q.ArtistOnly {
		return p.lookupPublicArtist(ctx, strings.TrimSpace(q.Artist))
	}
	title := cleanTrackTitle(q.Title)
	artist := strings.TrimSpace(q.Artist)
	album := strings.TrimSpace(q.Album)
	if title == "" {
		if album != "" && artist != "" {
			return p.searchAlbum(ctx, album, artist)
		}
		return Result{}, errors.New("Apple Music lookup requires title and artist")
	}
	if artist == "" {
		return Result{}, errors.New("Apple Music lookup requires title and artist")
	}
	return p.searchSong(ctx, title, artist, album)
}

type appleSearchResponse struct {
	Results struct {
		Songs struct {
			Data []appleCatalogItem `json:"data"`
		} `json:"songs"`
		Albums struct {
			Data []appleCatalogItem `json:"data"`
		} `json:"albums"`
		Artists struct {
			Data []appleCatalogItem `json:"data"`
		} `json:"artists"`
	} `json:"results"`
}

type appleAlbumResponse struct {
	Data []appleCatalogItem `json:"data"`
}

type appleArtworkMeta struct {
	URL    string `json:"url"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Bg     string `json:"bgColor"`
	T1     string `json:"textColor1"`
	T2     string `json:"textColor2"`
	T3     string `json:"textColor3"`
	T4     string `json:"textColor4"`
}

type appleCatalogItem struct {
	ID         string `json:"id"`
	Type       string `json:"type"`
	Attributes struct {
		Name           string                    `json:"name"`
		ArtistName     string                    `json:"artistName"`
		AlbumName      string                    `json:"albumName"`
		Duration       int                       `json:"durationInMillis"`
		ReleaseDate    string                    `json:"releaseDate"`
		URL            string                    `json:"url"`
		Genres         []string                  `json:"genreNames"`
		Artwork        appleArtworkMeta          `json:"artwork"`
		EditorialVideo map[string]map[string]any `json:"editorialVideo"`
	} `json:"attributes"`
	Relationships struct {
		Albums struct {
			Data []struct {
				ID string `json:"id"`
			} `json:"data"`
		} `json:"albums"`
	} `json:"relationships"`
}

func (p *AppleMusic) searchSong(ctx context.Context, title, artist, album string) (Result, error) {
	term := appleSongSearchTerm(title, artist, album)
	u, err := url.Parse(p.baseURL() + "/" + p.storefront() + "/search")
	if err != nil {
		return Result{}, err
	}
	params := u.Query()
	params.Set("term", term)
	params.Set("types", "songs")
	params.Set("limit", "10")
	params.Set("extend", "editorialVideo")
	params.Set("include", "albums")
	u.RawQuery = params.Encode()

	body, err := p.catalogGet(ctx, u.String())
	if err != nil {
		return Result{}, err
	}
	var parsed appleSearchResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return Result{}, fmt.Errorf("decode Apple Music search: %w", err)
	}
	type scoredHit struct {
		score int
		item  appleCatalogItem
	}
	ranked := make([]scoredHit, 0, len(parsed.Results.Songs.Data))
	for _, song := range parsed.Results.Songs.Data {
		sc, ok := scoreAppleHit(song, title, artist, album, false)
		if !ok || sc < appleMinMatchScore {
			continue
		}
		ranked = append(ranked, scoredHit{score: sc, item: song})
	}
	sort.SliceStable(ranked, func(i, j int) bool {
		return ranked[i].score > ranked[j].score
	})
	if len(ranked) == 0 {
		return Result{}, errors.New("Apple Music matching track not found")
	}

	var bestFallback *Result
	for idx, entry := range ranked {
		song := entry.item
		res := p.resultFromCatalogAttributes(song.Attributes.Artwork, song.Attributes.URL, song.Attributes.ReleaseDate, song.Attributes.Genres)
		if primary, alternate := p.extractMotionURLs(song.Attributes.EditorialVideo); primary != "" {
			res.MotionURL = primary
			res.MotionFallbackURL = alternate
			res.MotionStatus = "available"
			res.Status = "ok"
			return res, nil
		}
		if bestFallback == nil {
			cp := res
			cp.MotionStatus = "unavailable"
			cp.Status = "ok"
			bestFallback = &cp
		}
		// Avoid hammering Apple with too many album lookups if multiple hits lack motion.
		if idx >= 3 {
			continue
		}
		albumID := appleAlbumID(song)
		if albumID == "" {
			continue
		}
		if albumRes, ok := p.fetchAlbumMotion(ctx, albumID); ok {
			if albumRes.AlbumArtworkURL == "" {
				albumRes.AlbumArtworkURL = res.AlbumArtworkURL
			}
			if albumRes.ReleaseDate == "" {
				albumRes.ReleaseDate = res.ReleaseDate
				albumRes.Year = res.Year
			}
			if len(albumRes.Genres) == 0 {
				albumRes.Genres = res.Genres
			}
			if len(albumRes.Colors) == 0 {
				albumRes.Colors = res.Colors
			}
			return albumRes, nil
		}
	}
	if bestFallback != nil && (bestFallback.AlbumArtworkURL != "" || bestFallback.ReleaseDate != "" || len(bestFallback.Genres) > 0 || len(bestFallback.Colors) > 0) {
		return *bestFallback, nil
	}
	return Result{}, errors.New("Apple Music artwork unavailable")
}

func (p *AppleMusic) searchAlbum(ctx context.Context, album, artist string) (Result, error) {
	term := album
	if !strings.Contains(strings.ToLower(album), strings.ToLower(artist)) {
		term = artist + " " + album
	}
	u, err := url.Parse(p.baseURL() + "/" + p.storefront() + "/search")
	if err != nil {
		return Result{}, err
	}
	params := u.Query()
	params.Set("term", term)
	params.Set("types", "albums")
	params.Set("limit", "10")
	params.Set("extend", "editorialVideo")
	u.RawQuery = params.Encode()

	body, err := p.catalogGet(ctx, u.String())
	if err != nil {
		return Result{}, err
	}
	var parsed appleSearchResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return Result{}, fmt.Errorf("decode Apple Music album search: %w", err)
	}
	type scoredHit struct {
		score int
		item  appleCatalogItem
	}
	ranked := make([]scoredHit, 0, len(parsed.Results.Albums.Data))
	for _, rec := range parsed.Results.Albums.Data {
		sc, ok := scoreAppleHit(rec, album, artist, album, true)
		if !ok || sc < appleMinMatchScore {
			continue
		}
		ranked = append(ranked, scoredHit{score: sc, item: rec})
	}
	sort.SliceStable(ranked, func(i, j int) bool {
		return ranked[i].score > ranked[j].score
	})
	if len(ranked) == 0 {
		return Result{}, errors.New("Apple Music matching album not found")
	}
	var bestFallback *Result
	for _, entry := range ranked {
		rec := entry.item
		if isAppleCompilation(rec.Attributes.Name) {
			continue
		}
		res := p.resultFromCatalogAttributes(rec.Attributes.Artwork, rec.Attributes.URL, rec.Attributes.ReleaseDate, rec.Attributes.Genres)
		if primary, alternate := p.extractMotionURLs(rec.Attributes.EditorialVideo); primary != "" {
			res.MotionURL = primary
			res.MotionFallbackURL = alternate
			res.MotionStatus = "available"
			res.Status = "ok"
			return res, nil
		}
		if bestFallback == nil {
			cp := res
			cp.MotionStatus = "unavailable"
			cp.Status = "ok"
			bestFallback = &cp
		}
	}
	if bestFallback != nil {
		return *bestFallback, nil
	}
	return Result{}, errors.New("Apple Music album artwork unavailable")
}

func (p *AppleMusic) fetchAlbumMotion(ctx context.Context, albumID string) (Result, bool) {
	u, err := url.Parse(p.baseURL() + "/" + p.storefront() + "/albums/" + url.PathEscape(albumID))
	if err != nil {
		return Result{}, false
	}
	params := u.Query()
	params.Set("extend", "editorialVideo")
	u.RawQuery = params.Encode()

	body, err := p.catalogGet(ctx, u.String())
	if err != nil {
		return Result{}, false
	}
	var parsed appleAlbumResponse
	if err := json.Unmarshal(body, &parsed); err != nil || len(parsed.Data) == 0 {
		return Result{}, false
	}
	album := parsed.Data[0]
	if isAppleCompilation(album.Attributes.Name) {
		return Result{}, false
	}
	primary, alternate := p.extractMotionURLs(album.Attributes.EditorialVideo)
	if primary == "" {
		return Result{}, false
	}
	res := p.resultFromCatalogAttributes(album.Attributes.Artwork, album.Attributes.URL, album.Attributes.ReleaseDate, album.Attributes.Genres)
	res.MotionURL = primary
	res.MotionFallbackURL = alternate
	res.MotionStatus = "available"
	res.Status = "ok"
	return res, true
}

func (p *AppleMusic) resultFromCatalogAttributes(art appleArtworkMeta, itemURL, releaseDate string, genres []string) Result {
	out := Result{
		Provider:        p.ID(),
		AlbumArtworkURL: appleArtwork(art.URL, art.Width, art.Height),
		AlbumURL:        itemURL,
		Genres:          genres,
		ReleaseDate:     releaseDate,
		Colors:          appleColors(art),
	}
	if len(releaseDate) >= 4 {
		out.Year, _ = strconv.Atoi(releaseDate[:4])
	}
	return out
}

func (p *AppleMusic) extractMotionURLs(video map[string]map[string]any) (string, string) {
	if len(video) == 0 {
		return "", ""
	}
	link := func(key string) string {
		asset := video[key]
		if asset == nil {
			return ""
		}
		for _, field := range []string{"video", "videoUrl", "hlsUrl", "url"} {
			if raw, ok := asset[field].(string); ok {
				raw = strings.TrimSpace(raw)
				if raw != "" && p.safeAppleMotion(raw) {
					return raw
				}
			}
		}
		return ""
	}
	square := link("motionDetailSquare")
	if square == "" {
		square = link("motionSquareVideo1x1")
	}
	raw := link("motionDetailRaw")
	tall := link("motionDetailTall")
	if tall == "" {
		tall = link("motionTallVideo3x4")
	}
	candidates := make([]string, 0, 3)
	for _, u := range []string{square, raw, tall} {
		if u != "" {
			candidates = append(candidates, u)
		}
	}
	if len(candidates) == 0 {
		return "", ""
	}
	primary := candidates[0]
	alternate := ""
	for _, u := range candidates[1:] {
		if u != primary {
			alternate = u
			break
		}
	}
	return primary, alternate
}

func (p *AppleMusic) catalogGet(ctx context.Context, targetURL string) ([]byte, error) {
	if err := validateProviderURL(targetURL, p.AllowLocalHTTP); err != nil {
		return nil, fmt.Errorf("Apple Music URL invalid: %w", err)
	}
	for attempt := 0; attempt < 2; attempt++ {
		bearer, err := p.webToken(ctx)
		if err != nil {
			return nil, err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("Authorization", "Bearer "+bearer)
		req.Header.Set("Origin", "https://music.apple.com")
		req.Header.Set("Referer", "https://music.apple.com/")
		req.Header.Set("User-Agent", canvasUserAgent)
		req.Header.Set("Accept", "application/json")

		res, err := p.client().Do(req)
		if err != nil {
			return nil, err
		}
		body, readErr := io.ReadAll(io.LimitReader(res.Body, appleAPIBodyLimit+1))
		_ = res.Body.Close()

		if res.StatusCode == http.StatusUnauthorized {
			p.rejectToken(bearer)
			continue
		}
		if res.StatusCode < 200 || res.StatusCode >= 300 {
			return nil, fmt.Errorf("Apple Music HTTP %d", res.StatusCode)
		}
		if readErr != nil || len(body) > appleAPIBodyLimit {
			return nil, errors.New("Apple Music response invalid")
		}
		return body, nil
	}
	return nil, errors.New("Apple Music web player token rejected")
}

func (p *AppleMusic) rejectToken(bearer string) {
	p.mu.Lock()
	if p.rejected == nil {
		p.rejected = map[string]bool{}
	}
	p.rejected[bearer] = true
	if p.cachedToken == bearer {
		p.cachedToken = ""
		p.tokenExpires = time.Time{}
	}
	p.retryTokenAfter = time.Time{}
	p.mu.Unlock()
}

// webToken scrapes Apple Music's anonymous read-only bearer token from its web
// player JS bundle, matching BitChord's AppleMusicCanvas.token() implementation.
func (p *AppleMusic) webToken(ctx context.Context) (string, error) {
	now := time.Now()
	p.mu.Lock()
	if p.cachedToken != "" && now.Before(p.tokenExpires.Add(-appleTokenRefreshSkew)) {
		tok := p.cachedToken
		p.mu.Unlock()
		return tok, nil
	}
	p.mu.Unlock()

	// Serialize cold token scraping so concurrent artwork lookups share one scrape.
	p.tokenMu.Lock()
	defer p.tokenMu.Unlock()

	now = time.Now()
	p.mu.Lock()
	if p.cachedToken != "" && now.Before(p.tokenExpires.Add(-appleTokenRefreshSkew)) {
		tok := p.cachedToken
		p.mu.Unlock()
		return tok, nil
	}
	if now.Before(p.retryTokenAfter) {
		p.mu.Unlock()
		return "", errors.New("Apple Music web player token temporarily unavailable")
	}
	rejected := make(map[string]bool, len(p.rejected))
	for k, v := range p.rejected {
		rejected[k] = v
	}
	p.mu.Unlock()

	browseURL := p.webPlayerURL()
	html, err := p.fetchText(ctx, browseURL, appleAPIBodyLimit)
	if err != nil {
		if ctx.Err() == nil {
			p.markTokenBackoff()
		}
		return "", fmt.Errorf("fetch Apple Music web player: %w", err)
	}
	scriptPaths := uniqueStrings(appleScriptPathRe.FindAllString(html, -1))
	webBase := p.webBaseURL()

	for _, path := range scriptPaths {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		scriptURL := webBase + path
		script, err := p.fetchText(ctx, scriptURL, appleBundleBodyLimit)
		if err != nil {
			continue
		}
		jwt, exp, ok := pickAppleWebToken(script, rejected, now)
		if !ok {
			continue
		}
		p.mu.Lock()
		p.cachedToken = jwt
		p.tokenExpires = exp
		p.retryTokenAfter = time.Time{}
		p.mu.Unlock()
		return jwt, nil
	}

	if ctx.Err() == nil {
		p.markTokenBackoff()
	}
	return "", errors.New("Apple Music web player token not found")
}

func (p *AppleMusic) markTokenBackoff() {
	p.mu.Lock()
	p.retryTokenAfter = time.Now().Add(appleTokenRetryBackoff)
	p.mu.Unlock()
}

func (p *AppleMusic) fetchText(ctx context.Context, rawURL string, limit int64) (string, error) {
	if err := validateProviderURL(rawURL, p.AllowLocalHTTP); err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", canvasUserAgent)
	res, err := p.client().Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return "", fmt.Errorf("HTTP %d", res.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil || int64(len(body)) > limit {
		return "", errors.New("response exceeds size limit")
	}
	return string(body), nil
}

func pickAppleWebToken(script string, rejected map[string]bool, now time.Time) (string, time.Time, bool) {
	type candidate struct {
		jwt string
		exp time.Time
	}
	var valid []candidate
	for _, jwt := range uniqueStrings(appleJWTRe.FindAllString(script, -1)) {
		if rejected[jwt] {
			continue
		}
		exp, ok := appleJWTExpiry(jwt)
		if !ok || !exp.After(now) {
			continue
		}
		valid = append(valid, candidate{jwt: jwt, exp: exp})
	}
	if len(valid) == 0 {
		return "", time.Time{}, false
	}
	for _, c := range valid {
		if isAppleWebPlayerToken(c.jwt) {
			return c.jwt, c.exp, true
		}
	}
	return valid[0].jwt, valid[0].exp, true
}

func isAppleWebPlayerToken(jwt string) bool {
	parts := strings.Split(jwt, ".")
	if len(parts) != 3 {
		return false
	}
	header, err1 := base64.RawURLEncoding.DecodeString(parts[0])
	payload, err2 := base64.RawURLEncoding.DecodeString(parts[1])
	if err1 != nil || err2 != nil {
		return false
	}
	return strings.Contains(string(header), "WebPlayKid") || strings.Contains(string(payload), "AMPWebPlay")
}

func appleJWTExpiry(jwt string) (time.Time, bool) {
	parts := strings.Split(jwt, ".")
	if len(parts) != 3 {
		return time.Time{}, false
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return time.Time{}, false
	}
	m := appleJWTExpRe.FindSubmatch(payload)
	if len(m) < 2 {
		return time.Time{}, false
	}
	sec, err := strconv.ParseInt(string(m[1]), 10, 64)
	if err != nil || sec <= 0 {
		return time.Time{}, false
	}
	return time.Unix(sec, 0), true
}

func appleSongSearchTerm(title, artist, album string) string {
	var b strings.Builder
	lowerTitle := strings.ToLower(title)
	if artist != "" && !strings.Contains(lowerTitle, strings.ToLower(artist)) {
		b.WriteString(artist)
		b.WriteByte(' ')
	}
	b.WriteString(title)
	if album != "" && !strings.Contains(lowerTitle, strings.ToLower(album)) {
		b.WriteByte(' ')
		b.WriteString(album)
	}
	return strings.TrimSpace(b.String())
}

func scoreAppleHit(item appleCatalogItem, title, artist, album string, albumIsSelf bool) (int, bool) {
	hitName := strings.TrimSpace(item.Attributes.Name)
	hitArtist := strings.TrimSpace(item.Attributes.ArtistName)
	hitAlbum := strings.TrimSpace(item.Attributes.AlbumName)
	if albumIsSelf {
		hitAlbum = hitName
	}
	if isAppleCompilation(hitName) || isAppleCompilation(hitAlbum) {
		return 0, false
	}
	wanted := splitCanvasArtists(artist)
	credited := splitCanvasArtists(hitArtist)
	if len(wanted) == 0 || len(credited) == 0 {
		return 0, false
	}
	for _, want := range wanted {
		matched := false
		for _, got := range credited {
			if got == want {
				matched = true
				break
			}
		}
		if !matched {
			return 0, false
		}
	}

	score := 10
	wantTitle := normalizeCanvasText(title)
	gotTitle := normalizeCanvasText(hitName)
	switch {
	case gotTitle == wantTitle:
		score += 15
	case wantTitle != "" && (strings.Contains(gotTitle, wantTitle) || strings.Contains(wantTitle, gotTitle)):
		score += 7
	default:
		score -= 10
	}

	if album != "" && hitAlbum != "" {
		wantAlbum := normalizeCanvasText(album)
		gotAlbum := normalizeCanvasText(hitAlbum)
		switch {
		case gotAlbum == wantAlbum:
			score += 20
		case wantAlbum != "" && (strings.Contains(gotAlbum, wantAlbum) || strings.Contains(wantAlbum, gotAlbum)):
			score += 10
		}
	}

	lowerWant := strings.ToLower(title)
	lowerHit := strings.ToLower(hitName)
	for _, word := range appleEditionWords {
		inWant := strings.Contains(lowerWant, word)
		inHit := strings.Contains(lowerHit, word)
		if inWant && inHit {
			score += 5
		} else if inHit {
			score -= 3
		}
	}
	return score, true
}

func isAppleCompilation(name string) bool {
	lower := strings.ToLower(name)
	for _, m := range appleCompMarkers {
		if strings.Contains(lower, m) {
			return true
		}
	}
	return false
}

func appleAlbumID(song appleCatalogItem) string {
	if len(song.Relationships.Albums.Data) > 0 {
		id := strings.TrimSpace(song.Relationships.Albums.Data[0].ID)
		if id != "" && !strings.HasPrefix(id, "pl.") {
			return id
		}
	}
	raw := song.Attributes.URL
	idx := strings.Index(raw, "/album/")
	if idx < 0 {
		return ""
	}
	tail := raw[idx+len("/album/"):]
	if q := strings.IndexByte(tail, '?'); q >= 0 {
		tail = tail[:q]
	}
	if slash := strings.LastIndexByte(tail, '/'); slash >= 0 {
		tail = tail[slash+1:]
	}
	if appleDigitOnlyRe.MatchString(tail) {
		return tail
	}
	return ""
}

func (p *AppleMusic) lookupPublicArtist(ctx context.Context, artist string) (Result, error) {
	if artist == "" {
		return Result{}, errors.New("Apple Music artist lookup requires artist name")
	}
	pageURL, err := p.findArtistPageURL(ctx, artist)
	if err != nil {
		return Result{}, err
	}
	client := boundedAppleClient(p.HTTP)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, pageURL, nil)
	if err != nil {
		return Result{}, err
	}
	req.Header.Set("User-Agent", canvasUserAgent)
	page, err := client.Do(req)
	if err != nil {
		return Result{}, err
	}
	defer page.Body.Close()
	if page.StatusCode != http.StatusOK {
		return Result{}, fmt.Errorf("Apple public artist page HTTP %d", page.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(page.Body, appleAPIBodyLimit+1))
	if err != nil || len(body) > appleAPIBodyLimit {
		return Result{}, errors.New("Apple public artist page exceeds size limit")
	}
	art, err := parsePublicArtistPage(body)
	if err != nil {
		return Result{}, err
	}
	motionStatus := "unavailable"
	if art.motion != "" {
		motionStatus = "available"
	}
	return Result{
		Provider:         p.ID(),
		ArtistURL:        pageURL,
		ArtistArtworkURL: art.hero,
		ArtistLogoURL:    art.logo,
		MotionURL:        art.motion,
		MotionStatus:     motionStatus,
		Colors:           art.colors,
		Status:           "ok",
	}, nil
}

func (p *AppleMusic) findArtistPageURL(ctx context.Context, artist string) (string, error) {
	// Primary: Apple's public artist catalog lookup (iTunes search entity=musicArtist),
	// matching BitChord's AppleArtistArt.kt & artistArt.ts.
	u, _ := url.Parse("https://itunes.apple.com/search")
	v := u.Query()
	v.Set("term", artist)
	v.Set("entity", "musicArtist")
	v.Set("limit", "5")
	u.RawQuery = v.Encode()

	client := boundedAppleClient(p.HTTP)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err == nil {
		req.Header.Set("User-Agent", canvasUserAgent)
		if res, reqErr := client.Do(req); reqErr == nil {
			var search struct {
				Results []struct {
					Name string `json:"artistName"`
					ID   int64  `json:"artistId"`
					URL  string `json:"artistLinkUrl"`
				} `json:"results"`
			}
			if res.StatusCode == http.StatusOK && json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(&search) == nil {
				_ = res.Body.Close()
				for _, hit := range search.Results {
					if canon(hit.Name) != canon(artist) {
						continue
					}
					link := strings.Split(hit.URL, "?")[0]
					if matchURL(link, "music.apple.com") {
						return link, nil
					}
					if hit.ID > 0 {
						return fmt.Sprintf("https://music.apple.com/%s/artist/%d", p.storefront(), hit.ID), nil
					}
				}
			} else {
				_ = res.Body.Close()
			}
		}
	}

	// Fallback: amp-api artist search with anonymous web player token (BitChord artistArt.ts).
	searchURL, err := url.Parse(p.baseURL() + "/" + p.storefront() + "/search")
	if err != nil {
		return "", err
	}
	q := searchURL.Query()
	q.Set("term", artist)
	q.Set("types", "artists")
	q.Set("limit", "5")
	searchURL.RawQuery = q.Encode()
	body, err := p.catalogGet(ctx, searchURL.String())
	if err != nil {
		return "", errors.New("Apple public artist match not found")
	}
	var parsed appleSearchResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", errors.New("Apple public artist match not found")
	}
	for _, a := range parsed.Results.Artists.Data {
		if canon(a.Attributes.Name) == canon(artist) {
			link := strings.Split(a.Attributes.URL, "?")[0]
			if matchURL(link, "music.apple.com") {
				return link, nil
			}
		}
	}
	return "", errors.New("Apple public artist match not found")
}

func (p *AppleMusic) client() *http.Client {
	return boundedProviderClient(p.HTTP, p.AllowLocalHTTP)
}

func (p *AppleMusic) safeAppleMotion(raw string) bool {
	if p.AllowLocalHTTP {
		if err := validateProviderURL(raw, true); err == nil {
			return true
		}
	}
	return safeAppleMotion(raw)
}

func boundedAppleClient(base *http.Client) *http.Client {
	client := &http.Client{Timeout: 8 * time.Second}
	if base != nil {
		cp := *base
		client = &cp
		if client.Timeout == 0 {
			client.Timeout = 8 * time.Second
		}
	}
	previous := client.CheckRedirect
	client.CheckRedirect = func(req *http.Request, via []*http.Request) error {
		if len(via) >= 3 || !matchURL(req.URL.String(), "music.apple.com") {
			return errors.New("Apple public artist redirect rejected")
		}
		if previous != nil {
			return previous(req, via)
		}
		return nil
	}
	return client
}

type publicArtistArt struct {
	hero, logo, motion string
	colors             map[string]string
}

func parsePublicArtistPage(html []byte) (publicArtistArt, error) {
	marker := strings.Index(string(html), `id="serialized-server-data"`)
	if marker < 0 {
		return publicArtistArt{}, errors.New("Apple public artist data missing")
	}
	start := strings.IndexByte(string(html[marker:]), '>')
	if start < 0 {
		return publicArtistArt{}, errors.New("Apple public artist data malformed")
	}
	start += marker + 1
	end := strings.Index(string(html[start:]), "</script>")
	if end < 0 {
		return publicArtistArt{}, errors.New("Apple public artist data malformed")
	}
	var data any
	if err := json.Unmarshal(html[start:start+end], &data); err != nil {
		return publicArtistArt{}, err
	}
	header := findArtistHeader(data)
	if header == nil {
		return publicArtistArt{}, errors.New("Apple public artist header unavailable")
	}
	hero := dictionary(header["artwork"])
	if len(hero) == 0 {
		hero = dictionary(header["colorBackdropArtwork"])
	}
	w, _ := hero["width"].(float64)
	h, _ := hero["height"].(float64)
	if w <= 0 || h <= 0 {
		return publicArtistArt{}, errors.New("Apple public artist photo unavailable")
	}
	heroEdge := minInt(1200, int(w))
	heroURL := publicAppleArtwork(hero, heroEdge, int(float64(heroEdge)*h/w), "jpg")
	if heroURL == "" {
		return publicArtistArt{}, errors.New("Apple public artist photo URL invalid")
	}
	logo := dictionary(header["artistLogo"])
	logoW, _ := logo["width"].(float64)
	logoH, _ := logo["height"].(float64)
	logoURL := ""
	if logoW > 0 && logoH > 0 {
		logoEdge := minInt(1000, int(logoW))
		logoURL = publicAppleArtwork(logo, logoEdge, int(float64(logoEdge)*logoH/logoW), "png")
	}
	videoArtwork := dictionary(header["videoArtwork"])
	motion := dictionary(videoArtwork["motionArtistSquare1x1"])["video"]
	motionURL, _ := motion.(string)
	if !safeAppleMotion(motionURL) {
		motionURL = ""
	}
	colors := map[string]string{}
	for dst, src := range map[string]string{"background": "bgColor", "text1": "textColor1", "text2": "textColor2", "text3": "textColor3", "text4": "textColor4"} {
		if c, ok := hero[src].(string); ok && len(c) == 6 {
			colors[dst] = "#" + strings.ToLower(c)
		}
	}
	if c, ok := header["keyColor"].(string); ok && len(c) == 6 {
		colors["key"] = "#" + strings.ToLower(c)
	}
	return publicArtistArt{hero: heroURL, logo: logoURL, motion: motionURL, colors: colors}, nil
}

func findArtistHeader(node any) map[string]any {
	switch value := node.(type) {
	case map[string]any:
		if _, ok := value["artistLogo"]; ok {
			return value
		}
		for _, child := range value {
			if found := findArtistHeader(child); found != nil {
				return found
			}
		}
	case []any:
		for _, child := range value {
			if found := findArtistHeader(child); found != nil {
				return found
			}
		}
	}
	return nil
}

func dictionary(v any) map[string]any {
	obj, _ := v.(map[string]any)
	if obj == nil {
		return nil
	}
	inner, _ := obj["dictionary"].(map[string]any)
	if inner != nil {
		return inner
	}
	return obj
}

func publicAppleArtwork(meta map[string]any, w, h int, format string) string {
	template, _ := meta["url"].(string)
	if !strings.Contains(template, "{w}x{h}") || !matchURL(template, "mzstatic.com") {
		return ""
	}
	template = strings.ReplaceAll(template, "{w}", strconv.Itoa(w))
	template = strings.ReplaceAll(template, "{h}", strconv.Itoa(h))
	template = strings.ReplaceAll(template, "{c}", "bb")
	template = strings.ReplaceAll(template, "{f}", format)
	return template
}

func safeAppleMotion(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil {
		return false
	}
	host := strings.ToLower(u.Hostname())
	return host == "apple.com" ||
		strings.HasSuffix(host, ".apple.com") ||
		host == "mzstatic.com" ||
		strings.HasSuffix(host, ".mzstatic.com") ||
		host == "apple.comscoreresearch.com" ||
		strings.HasSuffix(host, ".apple.comscoreresearch.com")
}

func appleArtwork(raw string, w, h int) string {
	if !matchURL(raw, "mzstatic.com") || !strings.Contains(raw, "/{w}x{h}") || w <= 0 || h <= 0 {
		return ""
	}
	size := 1200
	if minInt(w, h) < size {
		size = minInt(w, h)
	}
	return strings.ReplaceAll(strings.ReplaceAll(raw, "{w}", strconv.Itoa(size)), "{h}", strconv.Itoa(size))
}

func appleColors(a appleArtworkMeta) map[string]string {
	out := map[string]string{}
	for k, v := range map[string]string{"background": a.Bg, "text1": a.T1, "text2": a.T2, "text3": a.T3, "text4": a.T4} {
		if len(v) == 6 {
			out[k] = "#" + strings.ToLower(v)
		}
	}
	return out
}

func canon(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	var b strings.Builder
	for _, r := range s {
		if r >= 'a' && r <= 'z' || r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func uniqueStrings(items []string) []string {
	seen := make(map[string]bool, len(items))
	out := make([]string, 0, len(items))
	for _, s := range items {
		if !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	return out
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
