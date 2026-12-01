package app

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"ytmusic-desktop/internal/music"
)

const maxImageBytes int64 = 10 << 20

var errImageNetworkDisabled = errors.New("image network disabled on metered connection")

func cacheImage(ctx context.Context, cache *music.DiskCache, client *http.Client, raw string) ([]byte, string, error) {
	return cacheImageWithPolicy(ctx, cache, client, raw, standardImageURL, true)
}
func standardImageURL(u *url.URL) bool {
	return u.Scheme == "https" && u.User == nil && (u.Port() == "" || u.Port() == "443") && imageHostAllowed(u.Hostname())
}
func cacheImageWithPolicy(ctx context.Context, cache *music.DiskCache, client *http.Client, raw string, allowed func(*url.URL) bool, allowNetwork bool) ([]byte, string, error) {
	u, e := url.Parse(raw)
	if e != nil || !allowed(u) {
		return nil, "", errors.New("image host denied")
	}
	if b, ok := cache.GetAny(raw, 0, -1); ok {
		if mime := imageContentType(b); mime != "" && int64(len(b)) <= maxImageBytes {
			return b, mime, nil
		}
	}
	if !allowNetwork {
		return nil, "", errImageNetworkDisabled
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
	mime = imageContentType(b)
	if mime == "" {
		return nil, "", errors.New("unrecognized image content")
	}
	_ = cache.Put(raw, 0, b)
	return b, mime, nil
}
func imageContentType(data []byte) string {
	mime := http.DetectContentType(data)
	if strings.HasPrefix(mime, "image/") {
		return mime
	}
	decoder := xml.NewDecoder(bytes.NewReader(data))
	for {
		token, err := decoder.Token()
		if err != nil {
			return ""
		}
		if root, ok := token.(xml.StartElement); ok {
			if root.Name.Local == "svg" && root.Name.Space == "http://www.w3.org/2000/svg" {
				return "image/svg+xml"
			}
			return ""
		}
	}
}
func imageHostAllowed(host string) bool {
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	for _, suffix := range []string{"ytimg.com", "googleusercontent.com", "ggpht.com", "mzstatic.com"} {
		if host == suffix || strings.HasSuffix(host, "."+suffix) {
			return true
		}
	}
	return false
}
func imageClient() *http.Client {
	return &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 3 {
			return errors.New("too many image redirects")
		}
		u := req.URL
		if u.Scheme != "https" || u.User != nil || (u.Port() != "" && u.Port() != "443") || !imageHostAllowed(u.Hostname()) {
			return errors.New("image redirect host denied")
		}
		return nil
	}}
}

func isImageProxyPath(path string) bool {
	return path == "/api/image" || path == "/api/artwork/signature/image"
}

func allowedLocalOrigin(raw, reqHost string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || u.Host == "" || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
		return false
	}
	return allowedLocalURLOrigin(u, reqHost)
}

func allowedLocalReferer(raw, reqHost string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.User != nil || u.Host == "" {
		return false
	}
	return allowedLocalURLOrigin(u, reqHost)
}

func allowedLocalURLOrigin(u *url.URL, reqHost string) bool {
	host := strings.ToLower(u.Hostname())
	port := u.Port()
	switch host {
	case "wails.localhost":
		if u.Scheme != "http" && u.Scheme != "https" && u.Scheme != "wails" {
			return false
		}
		return port == "" || port == "80" || port == "443" || (reqHost != "" && strings.EqualFold(u.Host, reqHost))
	case "127.0.0.1", "::1", "localhost":
		if u.Scheme != "http" {
			return false
		}
		return port == "5173" || port == "34115" || (reqHost != "" && strings.EqualFold(u.Host, reqHost))
	default:
		return false
	}
}

// allowSameOriginImageRequest authorizes native browser <img> requests to
// /api/image and /api/artwork/signature/image while rejecting cross-site/CSRF
// requests. Existing X-YTM-Client: desktop callers remain accepted unless
// explicitly marked cross-site or carrying a disallowed Origin/Referer.
func allowSameOriginImageRequest(r *http.Request) bool {
	if r.Method != http.MethodGet || !isImageProxyPath(r.URL.Path) {
		return false
	}
	if o := strings.TrimSpace(r.Header.Get("Origin")); o != "" && !allowedLocalOrigin(o, r.Host) {
		return false
	}
	sfs := strings.ToLower(strings.TrimSpace(r.Header.Get("Sec-Fetch-Site")))
	if sfs != "" && sfs != "same-origin" {
		return false
	}
	ref := strings.TrimSpace(r.Header.Get("Referer"))
	if ref != "" && !allowedLocalReferer(ref, r.Host) {
		return false
	}
	if r.Header.Get("X-YTM-Client") == "desktop" {
		return true
	}
	return sfs == "same-origin" || ref != ""
}
