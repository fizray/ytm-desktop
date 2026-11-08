package artwork

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type SignatureClient struct{ HTTP *http.Client }

func (s SignatureClient) Lookup(ctx context.Context, base, artist, key string) (string, error) {
	if strings.TrimSpace(base) == "" {
		return "", ErrNotConfigured
	}
	u, e := url.Parse(strings.TrimRight(base, "/") + "/signature")
	if e != nil || u.Scheme != "https" || u.User != nil {
		return "", errors.New("signature API URL must use HTTPS")
	}
	q := u.Query()
	q.Set("artist", artist)
	u.RawQuery = q.Encode()
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if e != nil {
		return "", e
	}
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	client := s.HTTP
	if client == nil {
		client = &http.Client{Timeout: 8 * time.Second}
	}
	res, e := client.Do(req)
	if e != nil {
		return "", e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return "", fmt.Errorf("signature API HTTP %d", res.StatusCode)
	}
	var out struct {
		SignatureURL string `json:"signatureUrl"`
	}
	if e = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&out); e != nil {
		return "", e
	}
	if !matchURL(out.SignatureURL, u.Hostname()) {
		return "", errors.New("signature image must come from configured API host")
	}
	return out.SignatureURL, nil
}
