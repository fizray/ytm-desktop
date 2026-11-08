package music

import (
	"bytes"
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"
)

const origin = "https://music.youtube.com"
const userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"

type Session struct {
	Cookies string    `json:"cookies"`
	Name    string    `json:"name"`
	Account string    `json:"account"`
	SavedAt time.Time `json:"savedAt"`
}
type Client struct {
	HTTP               *http.Client
	mu                 sync.RWMutex
	session            Session
	version            string
	playerURL          string
	signatureTimestamp int
	expired            bool
}

func New() *Client {
	return &Client{HTTP: &http.Client{Timeout: 25 * time.Second}, version: "1.20261104.01.00"}
}
func (c *Client) SetSession(s Session) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.session = s
	c.expired = false
}
func (c *Client) Expired() bool    { c.mu.RLock(); defer c.mu.RUnlock(); return c.expired }
func (c *Client) Session() Session { c.mu.RLock(); defer c.mu.RUnlock(); return c.session }

func (c *Client) Bootstrap(ctx context.Context) error {
	req, _ := http.NewRequestWithContext(ctx, "GET", origin, nil)
	req.Header.Set("User-Agent", userAgent)
	res, err := c.HTTP.Do(req)
	if err != nil {
		return errors.New("YouTube Music tidak dapat dijangkau")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("YouTube Music mengembalikan HTTP %d", res.StatusCode)
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if err != nil {
		return err
	}
	m := regexp.MustCompile(`"INNERTUBE_CLIENT_VERSION"\s*:\s*"([^"]+)"`).FindSubmatch(b)
	if len(m) == 2 {
		c.mu.Lock()
		c.version = string(m[1])
		c.mu.Unlock()
	}
	for _, pattern := range []string{`"(?:PLAYER_JS_URL|jsUrl)"\s*:\s*"([^"]+)"`, `src="(/s/player/[^"]+/base\.js)"`} {
		match := regexp.MustCompile(pattern).FindSubmatch(b)
		if len(match) == 2 {
			path := strings.ReplaceAll(string(match[1]), `\/`, `/`)
			if strings.HasPrefix(path, "/") {
				path = origin + path
			}
			c.mu.Lock()
			c.playerURL = path
			c.mu.Unlock()
			break
		}
	}
	return nil
}

func cookieValue(header, name string) string {
	for _, part := range strings.Split(header, ";") {
		kv := strings.SplitN(strings.TrimSpace(part), "=", 2)
		if len(kv) == 2 && kv[0] == name {
			return kv[1]
		}
	}
	return ""
}

func (c *Client) Request(ctx context.Context, endpoint string, payload map[string]any) (map[string]any, error) {
	c.mu.RLock()
	version, session := c.version, c.session
	c.mu.RUnlock()
	payload["context"] = map[string]any{"client": map[string]any{"clientName": "WEB_REMIX", "clientVersion": version, "hl": "en", "gl": "ID", "utcOffsetMinutes": 420}, "user": map[string]any{}}
	b, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	req, _ := http.NewRequestWithContext(ctx, "POST", origin+"/youtubei/v1/"+endpoint+"?prettyPrint=false", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Origin", origin)
	req.Header.Set("X-Origin", origin)
	req.Header.Set("X-Youtube-Client-Name", "67")
	req.Header.Set("X-Youtube-Client-Version", version)
	if session.Cookies != "" {
		req.Header.Set("Cookie", session.Cookies)
		sapisid := cookieValue(session.Cookies, "SAPISID")
		if sapisid == "" {
			sapisid = cookieValue(session.Cookies, "__Secure-3PAPISID")
		}
		if sapisid != "" {
			stamp := fmt.Sprint(time.Now().Unix())
			hash := sha1.Sum([]byte(stamp + " " + sapisid + " " + origin))
			req.Header.Set("Authorization", "SAPISIDHASH "+stamp+"_"+hex.EncodeToString(hash[:]))
		}
		req.Header.Set("X-Goog-AuthUser", "0")
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return nil, errors.New("Permintaan musik gagal. Periksa koneksi dan coba lagi")
	}
	defer res.Body.Close()
	if res.StatusCode == 401 || res.StatusCode == 403 {
		if session.Cookies != "" {
			c.mu.Lock()
			c.expired = true
			c.mu.Unlock()
		}
		return nil, errors.New("Akses akun ditolak. Masuk kembali atau coba lagi")
	}
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("Layanan musik mengembalikan HTTP %d", res.StatusCode)
	}
	var result map[string]any
	err = json.NewDecoder(io.LimitReader(res.Body, 16<<20)).Decode(&result)
	if err != nil {
		return nil, errors.New("Respons layanan musik tidak dapat dibaca")
	}
	if result["error"] != nil {
		return nil, errors.New("Layanan musik menolak permintaan")
	}
	return result, nil
}
