package app

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"ytmusic-desktop/internal/lyrics"
)

func lyricsTitle(v any) string { return lyricString(v) }
func lyricString(v any) string {
	switch x := v.(type) {
	case string:
		return x
	case map[string]any:
		if s, ok := x["simpleText"].(string); ok {
			return s
		}
		if s, ok := x["text"].(string); ok {
			return s
		}
		if runs, ok := x["runs"].([]any); ok {
			var b strings.Builder
			for _, r := range runs {
				b.WriteString(lyricString(r))
			}
			return b.String()
		}
		for _, z := range x {
			if s := lyricString(z); s != "" {
				return s
			}
		}
	case []any:
		var b strings.Builder
		for _, z := range x {
			b.WriteString(lyricString(z))
		}
		return b.String()
	}
	return ""
}
func lyricsBrowseID(raw any) string {
	found := ""
	var walk func(any)
	walk = func(v any) {
		switch x := v.(type) {
		case map[string]any:
			if tab, ok := x["tabRenderer"].(map[string]any); ok && strings.EqualFold(lyricsTitle(tab["title"]), "lyrics") {
				if ep, ok := tab["endpoint"].(map[string]any); ok {
					if be, ok := ep["browseEndpoint"].(map[string]any); ok {
						found = fmt.Sprint(be["browseId"])
					}
				}
			}
			for _, z := range x {
				if found == "" {
					walk(z)
				}
			}
		case []any:
			for _, z := range x {
				if found != "" {
					return
				}
				walk(z)
			}
		}
	}
	walk(raw)
	if found == "<nil>" {
		return ""
	}
	return found
}
func ytmDescription(raw any) string {
	found := ""
	var walk func(any)
	walk = func(v any) {
		switch x := v.(type) {
		case map[string]any:
			if d, ok := x["musicDescriptionShelfRenderer"]; ok && found == "" {
				found = lyricString(d)
			}
			if d, ok := x["description"]; ok && found == "" {
				found = lyricString(d)
			}
			for _, z := range x {
				if found == "" {
					walk(z)
				}
			}
		case []any:
			for _, z := range x {
				if found != "" {
					return
				}
				walk(z)
			}
		}
	}
	walk(raw)
	return strings.TrimSpace(found)
}
func ytmLyricsFetch(ctx context.Context, c interface {
	Request(context.Context, string, map[string]any) (map[string]any, error)
}, t lyrics.Track) (string, error) {
	next, err := c.Request(ctx, "next", map[string]any{"videoId": t.ID, "isAudioOnly": true})
	if err != nil {
		return "", err
	}
	id := lyricsBrowseID(next)
	if id == "" {
		return "", errors.New("YouTube Music lyrics tab unavailable")
	}
	page, err := c.Request(ctx, "browse", map[string]any{"browseId": id})
	if err != nil {
		return "", err
	}
	text := ytmDescription(page)
	if text == "" {
		return "", errors.New("YouTube Music lyrics description unavailable")
	}
	return text, nil
}
func safeTranslationURL(raw string) error {
	u, e := url.Parse(raw)
	if e != nil || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return errors.New("translation URL invalid")
	}
	if u.Scheme == "https" && u.Host != "" {
		return nil
	}
	if u.Scheme == "http" && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1" || u.Hostname() == "::1") {
		return nil
	}
	return errors.New("translation URL must use HTTPS or localhost HTTP")
}
func (b *Backend) configureLyrics(f Features) {
	// Keep backend lyric timestamps raw (Offset: 0); LyricsOffsetSeconds is persisted as a
	// preference and applied once in the frontend across synced focus, word highlight, seek,
	// imported lyrics, and romanization.
	b.Lyrics.Configure(lyrics.Config{Priority: append([]string(nil), f.LyricsProviders...), Disabled: f.LyricsDisabled, PreferWords: f.LyricsPreferWords, Offset: 0})
}
func (b *Backend) registerLyricsRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/lyrics/preferences", func(w http.ResponseWriter, r *http.Request) {
		f := b.featureSnapshot()
		var romanKey string
		romanConfigured := f.LyricsRomanizationURL != "" && b.Store.LoadSecret("lyrics-romanize", &romanKey) == nil
		jsonOut(w, map[string]any{"providers": f.LyricsProviders, "disabled": f.LyricsDisabled, "preferWords": f.LyricsPreferWords, "offsetSeconds": f.LyricsOffsetSeconds, "blurInactive": f.LyricsBlurInactive, "translation": map[string]any{"configured": f.LyricsTranslationURL != "" && f.LyricsTranslationTarget != "", "baseUrl": f.LyricsTranslationURL, "target": f.LyricsTranslationTarget}, "romanization": map[string]any{"configured": romanConfigured, "baseUrl": f.LyricsRomanizationURL, "language": f.LyricsRomanizationLanguage}})
	})
	mux.HandleFunc("DELETE /api/lyrics/translation", func(w http.ResponseWriter, r *http.Request) {
		if e := b.Translator.SetKey(""); e != nil {
			failure(w, 500, e)
			return
		}
		b.mu.Lock()
		next := b.Features
		next.LyricsTranslationURL = ""
		next.LyricsTranslationTarget = ""
		e := b.Store.Write("features.json", next)
		if e == nil {
			b.Features = next
		}
		b.mu.Unlock()
		if e != nil {
			failure(w, 500, e)
			return
		}
		jsonOut(w, map[string]bool{"configured": false})
	})
	mux.HandleFunc("PUT /api/lyrics/preferences", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Providers     []string        `json:"providers"`
			Disabled      map[string]bool `json:"disabled"`
			PreferWords   bool            `json:"preferWords"`
			OffsetSeconds int             `json:"offsetSeconds"`
			BlurInactive  *bool           `json:"blurInactive"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("lyrics preferences invalid"))
			return
		}
		b.mu.Lock()
		next := b.Features
		next.LyricsProviders = v.Providers
		next.LyricsDisabled = v.Disabled
		next.LyricsPreferWords = v.PreferWords
		next.LyricsOffsetSeconds = v.OffsetSeconds
		if v.BlurInactive != nil {
			next.LyricsBlurInactive = *v.BlurInactive
		}
		err := next.Validate()
		if err == nil {
			err = b.Store.Write("features.json", next)
		}
		if err == nil {
			b.Features = next
		}
		b.mu.Unlock()
		if err != nil {
			failure(w, 400, err)
			return
		}
		b.configureLyrics(next)
		jsonOut(w, map[string]any{"providers": next.LyricsProviders, "disabled": next.LyricsDisabled, "preferWords": next.LyricsPreferWords, "offsetSeconds": next.LyricsOffsetSeconds, "blurInactive": next.LyricsBlurInactive})
	})
	mux.HandleFunc("DELETE /api/lyrics/romanization", func(w http.ResponseWriter, r *http.Request) {
		if e := b.Store.DeleteSecret("lyrics-romanize"); e != nil {
			failure(w, 500, e)
			return
		}
		b.mu.Lock()
		next := b.Features
		next.LyricsRomanizationURL = ""
		next.LyricsRomanizationLanguage = ""
		e := b.Store.Write("features.json", next)
		if e == nil {
			b.Features = next
		}
		b.mu.Unlock()
		if e != nil {
			failure(w, 500, e)
			return
		}
		jsonOut(w, map[string]bool{"configured": false})
	})
	mux.HandleFunc("PUT /api/lyrics/translation", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			BaseURL string  `json:"baseUrl"`
			Target  string  `json:"target"`
			APIKey  *string `json:"apiKey"`
		}
		if decode(r, &v) != nil || safeTranslationURL(v.BaseURL) != nil || len(v.Target) < 2 || len(v.Target) > 16 {
			failure(w, 400, errors.New("translation configuration invalid"))
			return
		}
		if v.APIKey != nil {
			if err := b.Translator.SetKey(*v.APIKey); err != nil {
				failure(w, 400, err)
				return
			}
		}
		b.mu.Lock()
		next := b.Features
		next.LyricsTranslationURL = strings.TrimRight(v.BaseURL, "/")
		next.LyricsTranslationTarget = v.Target
		err := next.Validate()
		if err == nil {
			err = b.Store.Write("features.json", next)
		}
		if err == nil {
			b.Features = next
		}
		b.mu.Unlock()
		if err != nil {
			failure(w, 400, err)
			return
		}
		jsonOut(w, map[string]any{"configured": true, "target": next.LyricsTranslationTarget, "baseUrl": next.LyricsTranslationURL})
	})
	mux.HandleFunc("POST /api/lyrics/translate", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			ID       string `json:"id"`
			Title    string `json:"title"`
			Artist   string `json:"artist"`
			Album    string `json:"album"`
			Provider string `json:"provider"`
			Duration int    `json:"duration"`
			Source   *struct {
				Plain string `json:"plain"`
				Lines []struct {
					Start time.Duration `json:"start"`
					Text  string        `json:"text"`
				} `json:"lines"`
			} `json:"source"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("translation request invalid"))
			return
		}
		f := b.featureSnapshot()
		if f.LyricsTranslationURL == "" || f.LyricsTranslationTarget == "" {
			failure(w, 503, errors.New("translation is not configured"))
			return
		}
		target := f.LyricsTranslationTarget
		if target == "ui" {
			target = f.Language
			if target != "id" && target != "en" {
				failure(w, 400, errors.New("UI translation language is not supported"))
				return
			}
		}
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		var doc lyrics.Document
		if v.Source != nil {
			if len(v.Source.Lines) > 100 || len(v.Source.Plain) > 500000 {
				failure(w, 413, errors.New("translation source exceeds limits"))
				return
			}
			doc.Provider = "displayed"
			doc.Plain = v.Source.Plain
			for _, line := range v.Source.Lines {
				if line.Start < 0 || len(line.Text) > 5000 {
					failure(w, 400, errors.New("translation source line invalid"))
					return
				}
				doc.Lines = append(doc.Lines, lyrics.Line{Start: line.Start, Text: line.Text})
			}
		} else {
			var err error
			doc, _, err = b.Lyrics.Lookup(ctx, lyrics.Track{ID: v.ID, Title: v.Title, Artist: v.Artist, Album: v.Album, Duration: time.Duration(v.Duration) * time.Second}, v.Provider)
			if err != nil {
				failure(w, 502, err)
				return
			}
		}
		texts := []string{}
		starts := []time.Duration{}
		if len(doc.Lines) > 0 {
			for _, l := range doc.Lines {
				texts = append(texts, l.Text)
				starts = append(starts, l.Start)
			}
		} else {
			for _, line := range strings.Split(doc.Plain, "\n") {
				texts = append(texts, line)
				starts = append(starts, 0)
			}
		}
		if len(texts) > 100 {
			failure(w, 413, errors.New("translation exceeds 100 lyric lines"))
			return
		}
		for _, text := range texts {
			if len(text) > 5000 {
				failure(w, 400, errors.New("translation source line exceeds limit"))
				return
			}
		}
		translated := make([]lyrics.Line, 0, len(texts))
		for i, line := range texts {
			out, e := b.Translator.Translate(ctx, f.LyricsTranslationURL, target, line)
			if e != nil {
				failure(w, 502, e)
				return
			}
			translated = append(translated, lyrics.Line{Start: starts[i], Text: out})
		}
		var joined strings.Builder
		for i, l := range translated {
			if i > 0 {
				joined.WriteByte('\n')
			}
			joined.WriteString(l.Text)
		}
		doc.Translation = joined.String()
		jsonOut(w, map[string]any{"document": doc, "translationLines": translated, "target": target})
	})
	mux.HandleFunc("PUT /api/lyrics/romanization", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			BaseURL  string  `json:"baseUrl"`
			Language string  `json:"language"`
			APIKey   *string `json:"apiKey"`
		}
		if decode(r, &v) != nil || safeTranslationURL(v.BaseURL) != nil || v.Language == "" || len(v.Language) > 32 {
			failure(w, 400, errors.New("romanization configuration invalid"))
			return
		}
		if v.APIKey != nil {
			if len(*v.APIKey) > 512 || strings.ContainsAny(*v.APIKey, "\r\n") {
				failure(w, 400, errors.New("romanization key invalid"))
				return
			}
			if err := b.Store.SaveSecret("lyrics-romanize", *v.APIKey); err != nil {
				failure(w, 500, err)
				return
			}
		}
		b.mu.Lock()
		next := b.Features
		next.LyricsRomanizationURL = strings.TrimRight(v.BaseURL, "/")
		next.LyricsRomanizationLanguage = v.Language
		err := next.Validate()
		if err == nil {
			err = b.Store.Write("features.json", next)
		}
		if err == nil {
			b.Features = next
		}
		b.mu.Unlock()
		if err != nil {
			failure(w, 400, err)
			return
		}
		jsonOut(w, map[string]any{"configured": true, "language": next.LyricsRomanizationLanguage})
	})
	mux.HandleFunc("POST /api/lyrics/romanize", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Text     string `json:"text"`
			Language string `json:"language"`
		}
		if decode(r, &v) != nil || len(v.Text) > 5000 {
			failure(w, 400, errors.New("romanization request invalid"))
			return
		}
		f := b.featureSnapshot()
		if f.LyricsRomanizationURL == "" {
			jsonOut(w, map[string]any{"status": "unavailable", "error": "No romanization service configured"})
			return
		}
		var key string
		if err := b.Store.LoadSecret("lyrics-romanize", &key); err != nil {
			failure(w, 503, errors.New("romanization credential unavailable"))
			return
		}
		payload, _ := json.Marshal(map[string]string{"text": v.Text, "language": firstNonEmpty(v.Language, f.LyricsRomanizationLanguage), "apiKey": key})
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		req, e := http.NewRequestWithContext(ctx, http.MethodPost, f.LyricsRomanizationURL+"/romanize", bytes.NewReader(payload))
		if e != nil {
			failure(w, 400, e)
			return
		}
		req.Header.Set("Content-Type", "application/json")
		res, e := http.DefaultClient.Do(req)
		if e != nil {
			failure(w, 502, e)
			return
		}
		defer res.Body.Close()
		var out struct {
			RomanizedText string `json:"romanizedText"`
		}
		if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&out) != nil || out.RomanizedText == "" {
			failure(w, 502, errors.New("romanization service failed"))
			return
		}
		jsonOut(w, map[string]any{"status": "ok", "romanized": out.RomanizedText})
	})
	mux.HandleFunc("POST /api/lyrics/import", func(w http.ResponseWriter, r *http.Request) {
		name := r.URL.Query().Get("filename")
		if name == "" {
			name = r.Header.Get("X-Filename")
		}
		if len(name) > 255 {
			failure(w, 400, errors.New("filename invalid"))
			return
		}
		data, e := io.ReadAll(io.LimitReader(r.Body, (16<<20)+1))
		if e != nil || len(data) > 16<<20 {
			failure(w, 413, errors.New("lyrics import exceeds 16 MB"))
			return
		}
		doc, e := lyrics.ReadEmbeddedBytes(name, data)
		if e != nil {
			failure(w, 400, e)
			return
		}
		jsonOut(w, doc)
	})
}
func firstNonEmpty(v, def string) string {
	if strings.TrimSpace(v) != "" {
		return strings.TrimSpace(v)
	}
	return def
}

var _ = json.Valid
