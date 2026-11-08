package artwork

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
	"ytmusic-desktop/internal/store"
)

type AppleMusic struct {
	mu                         sync.Mutex
	store                      *store.Store
	HTTP                       *http.Client
	BaseURL, Storefront, token string
}

func NewAppleMusic(s *store.Store) *AppleMusic {
	p := &AppleMusic{store: s, HTTP: &http.Client{Timeout: 8 * time.Second}, BaseURL: "https://api.music.apple.com/v1/catalog", Storefront: "us"}
	_ = s.LoadSecret("apple-music", &p.token)
	return p
}
func (p *AppleMusic) ID() string { return "apple-music" }
func (p *AppleMusic) SetStorefront(v string) {
	p.mu.Lock()
	p.Storefront = strings.ToLower(strings.TrimSpace(v))
	p.mu.Unlock()
}
func (p *AppleMusic) ConfigureToken(v string) error {
	v = strings.TrimSpace(v)
	if len(v) > 8192 || strings.ContainsAny(v, "\r\n") {
		return errors.New("Apple Music developer token invalid")
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	if v == "" {
		if e := p.store.DeleteSecret("apple-music"); e != nil {
			return e
		}
	} else if e := p.store.SaveSecret("apple-music", v); e != nil {
		return e
	}
	p.token = v
	return nil
}
func (p *AppleMusic) Configured() bool { p.mu.Lock(); defer p.mu.Unlock(); return p.token != "" }

type appleSearch struct {
	Results struct {
		Songs struct {
			Data []appleResource `json:"data"`
		} `json:"songs"`
		Albums struct {
			Data []appleResource `json:"data"`
		} `json:"albums"`
		Artists struct {
			Data []appleResource `json:"data"`
		} `json:"artists"`
	} `json:"results"`
}
type appleResource struct {
	ID         string `json:"id"`
	Type       string `json:"type"`
	Attributes struct {
		Name        string   `json:"name"`
		ArtistName  string   `json:"artistName"`
		AlbumName   string   `json:"albumName"`
		Duration    int      `json:"durationInMillis"`
		ReleaseDate string   `json:"releaseDate"`
		URL         string   `json:"url"`
		Genres      []string `json:"genreNames"`
		Artwork     struct {
			URL    string `json:"url"`
			Width  int    `json:"width"`
			Height int    `json:"height"`
			Bg     string `json:"bgColor"`
			T1     string `json:"textColor1"`
			T2     string `json:"textColor2"`
			T3     string `json:"textColor3"`
			T4     string `json:"textColor4"`
		} `json:"artwork"`
	} `json:"attributes"`
}

func (p *AppleMusic) Lookup(ctx context.Context, q Query) (Result, error) {
	p.mu.Lock()
	token, storefront := p.token, p.Storefront
	p.mu.Unlock()
	if q.ArtistOnly {
		v, err := p.lookupPublicArtist(ctx, q.Artist)
		if err == nil {
			return v, nil
		}
		if token == "" {
			return Result{}, err
		}
	}
	if token == "" {
		return Result{}, ErrNotConfigured
	}
	u, e := url.Parse(strings.TrimRight(p.BaseURL, "/") + "/" + storefront + "/search")
	if e != nil {
		return Result{}, e
	}
	params := u.Query()
	params.Set("term", strings.TrimSpace(q.Title+" "+q.Artist+" "+q.Album))
	params.Set("types", "songs,albums,artists")
	params.Set("limit", "10")
	u.RawQuery = params.Encode()
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if e != nil {
		return Result{}, e
	}
	req.Header.Set("Authorization", "Bearer "+token)
	res, e := p.HTTP.Do(req)
	if e != nil {
		return Result{}, e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return Result{}, fmt.Errorf("Apple Music HTTP %d", res.StatusCode)
	}
	var body appleSearch
	if e = json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&body); e != nil {
		return Result{}, e
	}
	out := Result{Provider: p.ID(), Status: "not-found"}
	if q.ArtistOnly {
		for _, a := range body.Results.Artists.Data {
			if canon(a.Attributes.Name) == canon(q.Artist) {
				out.ArtistURL = a.Attributes.URL
				out.ArtistArtworkURL = appleArtwork(a.Attributes.Artwork.URL, a.Attributes.Artwork.Width, a.Attributes.Artwork.Height)
				out.Genres = a.Attributes.Genres
				out.Colors = appleColors(a.Attributes.Artwork)
				out.Status = "ok"
				return out, nil
			}
		}
		return out, errors.New("Apple Music artist match not found")
	}
	var matched *appleResource
	for i := range body.Results.Songs.Data {
		a := &body.Results.Songs.Data[i].Attributes
		if canon(a.Name) != canon(q.Title) || canon(a.ArtistName) != canon(q.Artist) {
			continue
		}
		if q.Album != "" && a.AlbumName != "" && canon(a.AlbumName) != canon(q.Album) {
			continue
		}
		if q.DurationSeconds > 0 && a.Duration > 0 && abs(q.DurationSeconds-a.Duration/1000) > maxInt(4, q.DurationSeconds/30) {
			continue
		}
		matched = &body.Results.Songs.Data[i]
		break
	}
	if matched == nil {
		return out, errors.New("Apple Music recording match not found")
	}
	a := matched.Attributes
	for _, album := range body.Results.Albums.Data {
		if canon(album.Attributes.Name) == canon(q.Album) && canon(album.Attributes.ArtistName) == canon(q.Artist) {
			a = album.Attributes
			break
		}
	}
	out.AlbumArtworkURL = appleArtwork(a.Artwork.URL, a.Artwork.Width, a.Artwork.Height)
	for _, album := range body.Results.Albums.Data {
		if canon(album.Attributes.Name) == canon(q.Album) && canon(album.Attributes.ArtistName) == canon(q.Artist) {
			out.AlbumURL = album.Attributes.URL
			break
		}
	}
	out.Genres = a.Genres
	out.ReleaseDate = a.ReleaseDate
	if len(a.ReleaseDate) >= 4 {
		out.Year, _ = strconv.Atoi(a.ReleaseDate[:4])
	}
	out.Colors = appleColors(a.Artwork)
	if out.AlbumArtworkURL == "" {
		return Result{}, errors.New("Apple Music artwork unavailable")
	}
	out.Status = "ok"
	return out, nil
}

func (p *AppleMusic) lookupPublicArtist(ctx context.Context, artist string) (Result, error) {
	u, _ := url.Parse("https://itunes.apple.com/search")
	v := u.Query()
	v.Set("term", artist)
	v.Set("entity", "musicArtist")
	v.Set("limit", "5")
	u.RawQuery = v.Encode()
	client := boundedAppleClient(p.HTTP)
	res, err := client.Get(u.String())
	if err != nil {
		return Result{}, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return Result{}, fmt.Errorf("Apple public artist search HTTP %d", res.StatusCode)
	}
	var search struct {
		Results []struct {
			Name string `json:"artistName"`
			URL  string `json:"artistLinkUrl"`
		} `json:"results"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(&search); err != nil {
		return Result{}, err
	}
	var pageURL string
	for _, hit := range search.Results {
		if canon(hit.Name) == canon(artist) && matchURL(hit.URL, "music.apple.com") {
			pageURL = hit.URL
			break
		}
	}
	if pageURL == "" {
		return Result{}, errors.New("Apple public artist match not found")
	}
	page, err := client.Get(pageURL)
	if err != nil {
		return Result{}, err
	}
	defer page.Body.Close()
	if page.StatusCode != http.StatusOK {
		return Result{}, fmt.Errorf("Apple public artist page HTTP %d", page.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(page.Body, (4<<20)+1))
	if err != nil || len(body) > 4<<20 {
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
	return Result{Provider: "apple-music", ArtistURL: pageURL, ArtistArtworkURL: art.hero, ArtistLogoURL: art.logo, MotionURL: art.motion, MotionStatus: motionStatus, Colors: art.colors, Status: "ok"}, nil
}

func boundedAppleClient(base *http.Client) *http.Client {
	client := &http.Client{Timeout: 8 * time.Second}
	if base != nil {
		copy := *base
		client = &copy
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
	return host == "apple.com" || strings.HasSuffix(host, ".apple.com") || host == "apple.comscoreresearch.com" || strings.HasSuffix(host, ".apple.comscoreresearch.com")
}
func appleArtwork(raw string, w, h int) string {
	if !matchURL(raw, "mzstatic.com") || !strings.Contains(raw, "/{w}x{h}") || w <= 0 || h <= 0 {
		return ""
	}
	size := 1200
	if w > 0 && h > 0 && minInt(w, h) < size {
		size = minInt(w, h)
	}
	return strings.ReplaceAll(strings.ReplaceAll(raw, "{w}", strconv.Itoa(size)), "{h}", strconv.Itoa(size))
}
func appleColors(a struct {
	URL    string `json:"url"`
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Bg     string `json:"bgColor"`
	T1     string `json:"textColor1"`
	T2     string `json:"textColor2"`
	T3     string `json:"textColor3"`
	T4     string `json:"textColor4"`
}) map[string]string {
	out := map[string]string{}
	for k, v := range map[string]string{"background": a.Bg, "text1": a.T1, "text2": a.T2, "text3": a.T3, "text4": a.T4} {
		if len(v) == 6 {
			out[k] = "#" + v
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
func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
}
func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
