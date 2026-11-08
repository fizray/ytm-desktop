package app

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"ytmusic-desktop/internal/music"
)

const maxImageBytes int64 = 10 << 20

func cacheImage(ctx context.Context, cache *music.DiskCache, client *http.Client, raw string) ([]byte, string, error) {
	u, e := url.Parse(raw)
	if e != nil || u.Scheme != "https" || u.User != nil || !imageHostAllowed(u.Hostname()) {
		return nil, "", errors.New("image host denied")
	}
	if b, ok := cache.GetAny(raw, 0, -1); ok {
		return b, http.DetectContentType(b), nil
	}
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if e != nil {
		return nil, "", e
	}
	res, e := client.Do(req)
	if e != nil {
		return nil, "", e
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, "", errors.New("image fetch failed")
	}
	mime := res.Header.Get("Content-Type")
	if !strings.HasPrefix(mime, "image/") {
		return nil, "", errors.New("invalid image content type")
	}
	b, e := io.ReadAll(io.LimitReader(res.Body, maxImageBytes+1))
	if e != nil {
		return nil, "", e
	}
	if int64(len(b)) > maxImageBytes {
		return nil, "", errors.New("image too large")
	}
	_ = cache.Put(raw, 0, b)
	return b, mime, nil
}
func imageHostAllowed(host string) bool {
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	for _, suffix := range []string{"ytimg.com", "googleusercontent.com", "ggpht.com"} {
		if host == suffix || strings.HasSuffix(host, "."+suffix) {
			return true
		}
	}
	return false
}
func imageClient() *http.Client { return &http.Client{Timeout: 8 * time.Second} }
