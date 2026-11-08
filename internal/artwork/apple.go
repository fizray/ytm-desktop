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
