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
	"time"
)

type ITunes struct {
	HTTP    *http.Client
	BaseURL string
	Country string
}

func (p ITunes) ID() string { return "itunes" }
func (p ITunes) Lookup(ctx context.Context, q Query) (Result, error) {
	if p.HTTP == nil {
		p.HTTP = &http.Client{Timeout: 8 * time.Second}
	}
	base := p.BaseURL
	if base == "" {
		base = "https://itunes.apple.com/search"
	}
	u, e := url.Parse(base)
	if e != nil {
		return Result{}, e
	}
	v := u.Query()
	v.Set("term", strings.TrimSpace(q.Title+" "+q.Artist+" "+q.Album))
	v.Set("entity", "song")
	v.Set("media", "music")
	v.Set("limit", "25")
	country := p.Country
	if country == "" {
		country = "us"
	}
	v.Set("country", country)
	u.RawQuery = v.Encode()
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if e != nil {
		return Result{}, e
	}
	res, e := p.HTTP.Do(req)
	if e != nil {
		return Result{}, e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return Result{}, fmt.Errorf("iTunes Search HTTP %d", res.StatusCode)
	}
	var body struct {
		Results []struct {
			Track    string `json:"trackName"`
			Artist   string `json:"artistName"`
			Album    string `json:"collectionName"`
			Artwork  string `json:"artworkUrl100"`
			AlbumURL string `json:"collectionViewUrl"`
			Release  string `json:"releaseDate"`
			Genre    string `json:"primaryGenreName"`
			Millis   int    `json:"trackTimeMillis"`
		} `json:"results"`
	}
	if e = json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(&body); e != nil {
		return Result{}, e
	}
	for _, x := range body.Results {
		if canon(x.Track) != canon(q.Title) || canon(x.Artist) != canon(q.Artist) || q.Album != "" && x.Album != "" && canon(x.Album) != canon(q.Album) {
			continue
		}
		if q.DurationSeconds > 0 && x.Millis > 0 && abs(q.DurationSeconds-x.Millis/1000) > maxInt(5, q.DurationSeconds/25) {
			continue
		}
		art := secureITunesURL(x.Artwork)
		if art == "" {
			continue
		}
		year := 0
		if len(x.Release) >= 4 {
			year, _ = strconv.Atoi(x.Release[:4])
		}
		out := Result{Provider: p.ID(), AlbumArtworkURL: art, AlbumURL: secureITunesURL(x.AlbumURL), ReleaseDate: x.Release, Year: year, Status: "ok"}
		if x.Genre != "" {
			out.Genres = []string{x.Genre}
		}
		return out, nil
	}
	return Result{}, errors.New("iTunes matching release not found")
}
func secureITunesURL(raw string) string {
	u, e := url.Parse(raw)
	if e != nil || u.User != nil {
		return ""
	}
	host := strings.ToLower(u.Hostname())
	if host != "mzstatic.com" && !strings.HasSuffix(host, ".mzstatic.com") {
		return ""
	}
	u.Scheme = "https"
	u.Host = host
	return u.String()
}
