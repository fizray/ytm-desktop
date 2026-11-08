package lyrics

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"ytmusic-desktop/internal/store"
)

type Translator struct {
	mu    sync.Mutex
	store *store.Store
	http  *http.Client
	key   string
	cache map[string]string
}

func NewTranslator(s *store.Store) *Translator {
	t := &Translator{store: s, http: &http.Client{Timeout: 12 * time.Second}, cache: map[string]string{}}
	_ = s.LoadSecret("lyrics-translate", &t.key)
	return t
}
func (t *Translator) Configured() bool { t.mu.Lock(); defer t.mu.Unlock(); return t.key != "" }
func (t *Translator) SetKey(key string) error {
	key = strings.TrimSpace(key)
	if len(key) > 512 || strings.ContainsAny(key, "\r\n") {
		return errors.New("translation key invalid")
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	var err error
	if key == "" {
		err = t.store.DeleteSecret("lyrics-translate")
	} else {
		err = t.store.SaveSecret("lyrics-translate", key)
	}
	if err != nil {
		return err
	}
	t.key = key
	t.cache = map[string]string{}
	return nil
}
func (t *Translator) Translate(ctx context.Context, base, target, text string) (string, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return "", nil
	}
	if len(text) > 5000 {
		return "", errors.New("translation text exceeds limit")
	}
	target = strings.TrimSpace(target)
	if target == "" || len(target) > 16 {
		return "", errors.New("translation target is required")
	}
	key := base + "\x00" + target + "\x00" + text
	t.mu.Lock()
	if v, ok := t.cache[key]; ok {
		t.mu.Unlock()
		return v, nil
	}
	apiKey := t.key
	t.mu.Unlock()
	base = strings.TrimRight(base, "/")
	if base == "" {
		base = "https://libretranslate.com"
	}
	payload := map[string]string{"q": text, "source": "auto", "target": target, "format": "text"}
	if apiKey != "" {
		payload["api_key"] = apiKey
	}
	body, _ := json.Marshal(payload)
	req, e := http.NewRequestWithContext(ctx, http.MethodPost, base+"/translate", bytes.NewReader(body))
	if e != nil {
		return "", e
	}
	req.Header.Set("Content-Type", "application/json")
	res, e := t.http.Do(req)
	if e != nil {
		return "", e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return "", fmt.Errorf("translation HTTP %d", res.StatusCode)
	}
	var out struct {
		TranslatedText string `json:"translatedText"`
	}
	if e = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&out); e != nil || strings.TrimSpace(out.TranslatedText) == "" {
		return "", errors.New("translation response invalid")
	}
	t.mu.Lock()
	t.cache[key] = out.TranslatedText
	t.mu.Unlock()
	return out.TranslatedText, nil
}
