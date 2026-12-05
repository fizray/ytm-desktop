package app

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"ytmusic-desktop/internal/lyrics"
)

func TestTranslationFollowsUILanguageAndPreservesKey(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	b.Lyrics = lyrics.New([]lyrics.Provider{lyrics.PlainProvider{Fetch: func(context.Context, lyrics.Track) (string, error) { return "hello", nil }}}, lyrics.Config{Priority: []string{"youtube-music"}})
	var receivedTarget string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload map[string]string
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Error(err)
		}
		receivedTarget = payload["target"]
		if payload["api_key"] != "fixture-key" {
			t.Errorf("key lost during target update")
		}
		_, _ = w.Write([]byte(`{"translatedText":"translated"}`))
	}))
	defer server.Close()
	if err := b.Translator.SetKey("fixture-key"); err != nil {
		t.Fatal(err)
	}
	h := b.Handler(nil)
	request := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	for _, tc := range []struct{ mode, language, want string }{{"ui", "id", "id"}, {"ui", "en", "en"}, {"fr", "en", "fr"}} {
		b.mu.Lock()
		b.Features.Language = tc.language
		b.mu.Unlock()
		config, _ := json.Marshal(map[string]string{"baseUrl": server.URL, "target": tc.mode})
		if w := request("PUT", "/api/lyrics/translation", string(config)); w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
		w := request("POST", "/api/lyrics/translate", `{"id":"abcdefghijk","title":"Fixture","artist":"Fixture","provider":"youtube-music"}`)
		if w.Code != 200 || receivedTarget != tc.want || !strings.Contains(w.Body.String(), `"target":"`+tc.want+`"`) {
			t.Fatalf("mode=%s language=%s target=%s response=%d %s", tc.mode, tc.language, receivedTarget, w.Code, w.Body.String())
		}
	}
}

type fakeLyricsYTM struct{ calls []string }

func TestLyricsBlurPreferencePersistsAndOlderClientsPreserveIt(t *testing.T) {
	dir := t.TempDir()
	b, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	h := b.Handler(nil)
	request := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := request("GET", "/api/lyrics/preferences", ""); !strings.Contains(w.Body.String(), `"blurInactive":true`) {
		t.Fatal(w.Body.String())
	}
	if w := request("PUT", "/api/lyrics/preferences", `{"providers":["lrclib"],"disabled":{},"preferWords":true,"offsetSeconds":0,"blurInactive":false}`); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := request("PUT", "/api/lyrics/preferences", `{"providers":["lrclib"],"disabled":{},"preferWords":false,"offsetSeconds":0}`); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if b.featureSnapshot().LyricsBlurInactive {
		t.Fatal("older lyric client reset blur preference")
	}
	previous := b.featureSnapshot()
	next := DefaultFeatures()
	preserveOmittedFeatures(&next, previous, map[string]json.RawMessage{})
	if next.LyricsBlurInactive {
		t.Fatal("older global preferences client reset blur")
	}
	reopened, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	if reopened.featureSnapshot().LyricsBlurInactive {
		t.Fatal("blur preference did not persist")
	}
}

func TestTranslationUsesDisplayedSourceAndRejectsInvalidSource(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	b.Lyrics = lyrics.New([]lyrics.Provider{lyrics.PlainProvider{Fetch: func(context.Context, lyrics.Track) (string, error) {
		t.Error("displayed source must bypass provider lookup")
		return "wrong provider lyrics", nil
	}}}, lyrics.Config{Priority: []string{"youtube-music"}})
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload map[string]string
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Error(err)
		}
		if payload["q"] != "Imported text" {
			t.Errorf("translated wrong source: %q", payload["q"])
		}
		calls++
		_, _ = w.Write([]byte(`{"translatedText":"Teks impor"}`))
	}))
	defer server.Close()
	b.Features.LyricsTranslationURL = server.URL
	b.Features.LyricsTranslationTarget = "id"
	h := b.Handler(nil)
	request := func(body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("POST", "/api/lyrics/translate", strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	for _, source := range []string{`{"plain":"Imported text","lines":[]}`, `{"plain":"","lines":[{"start":5000000000,"text":"Imported text"}]}`} {
		w := request(`{"id":"abcdefghijk","source":` + source + `}`)
		if w.Code != 200 || !strings.Contains(w.Body.String(), "Teks impor") {
			t.Fatal(w.Code, w.Body.String())
		}
		if strings.Contains(source, `5000000000`) && !strings.Contains(w.Body.String(), `"start":5000000000`) {
			t.Fatal("timestamp lost")
		}
	}
	before := calls
	for _, source := range []string{`{"lines":[{"start":-1,"text":"Imported text"}]}`, `{"lines":[{"start":0,"text":"` + strings.Repeat("x", 5001) + `"}]}`} {
		if w := request(`{"source":` + source + `}`); w.Code != 400 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	if calls != before {
		t.Fatal("invalid document sent to translation service")
	}
}

func TestRomanizationContractPreservesKeyAndDisconnects(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload map[string]string
		if r.URL.Path != "/romanize" {
			t.Errorf("unexpected path %s", r.URL.Path)
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Error(err)
		}
		if payload["text"] != "안녕하세요" || payload["language"] != "ko" || payload["apiKey"] != "fixture-key" {
			t.Errorf("bad romanization payload")
		}
		_, _ = w.Write([]byte(`{"romanizedText":"annyeonghaseyo"}`))
	}))
	defer server.Close()
	h := b.Handler(nil)
	request := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	for _, key := range []bool{true, false} {
		config := map[string]string{"baseUrl": server.URL, "language": "ko"}
		if key {
			config["apiKey"] = "fixture-key"
		}
		body, _ := json.Marshal(config)
		if w := request("PUT", "/api/lyrics/romanization", string(body)); w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	if w := request("POST", "/api/lyrics/romanize", `{"text":"안녕하세요"}`); w.Code != 200 || !strings.Contains(w.Body.String(), "annyeonghaseyo") {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := request("GET", "/api/lyrics/preferences", ""); strings.Contains(w.Body.String(), "fixture-key") {
		t.Fatal("preferences exposed secret")
	}
	if w := request("DELETE", "/api/lyrics/romanization", ""); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := request("POST", "/api/lyrics/romanize", `{"text":"안녕하세요"}`); !strings.Contains(w.Body.String(), `"status":"unavailable"`) {
		t.Fatal(w.Body.String())
	}
}

func (f *fakeLyricsYTM) Request(_ context.Context, endpoint string, payload map[string]any) (map[string]any, error) {
	f.calls = append(f.calls, endpoint)
	if endpoint == "next" {
		return map[string]any{"tabs": []any{map[string]any{"tabRenderer": map[string]any{"title": map[string]any{"simpleText": "Lyrics"}, "endpoint": map[string]any{"browseEndpoint": map[string]any{"browseId": "FEmusic_lyrics"}}}}}}, nil
	}
	return map[string]any{"musicDescriptionShelfRenderer": map[string]any{"description": map[string]any{"runs": []any{map[string]any{"text": "line one"}}}}}, nil
}

func TestPreferencesPreserveAddedFieldsWhenOlderClientOmitsThem(t *testing.T) {
	previous := DefaultFeatures()
	previous.LyricsPreferWords = true
	previous.ListenBrainzEnabled = true
	v := DefaultFeatures()
	raw := map[string]json.RawMessage{"lyricsPreferWords": json.RawMessage("false")}
	preserveOmittedFeatures(&v, previous, raw)
	if !v.ListenBrainzEnabled || v.LyricsPreferWords {
		t.Fatal("omitted fields should persist and explicit false should apply")
	}
	if err := v.Validate(); err != nil {
		t.Fatal(err)
	}
}
func TestYTMUsesLyricsTabBrowseEndpoint(t *testing.T) {
	c := &fakeLyricsYTM{}
	got, e := ytmLyricsFetch(context.Background(), c, lyrics.Track{ID: "abc12345678"})
	if e != nil || got != "line one" || len(c.calls) != 2 || c.calls[0] != "next" || c.calls[1] != "browse" {
		t.Fatalf("unexpected lyrics flow: %q %v calls=%v", got, e, c.calls)
	}
	id := lyricsBrowseID(map[string]any{"title": map[string]any{"simpleText": "Home"}})
	if id != "" {
		t.Fatalf("selected unrelated tab: %q", id)
	}
}

type stubLyricsProvider struct {
	id  string
	doc lyrics.Document
}

func (p stubLyricsProvider) ID() string { return p.id }
func (p stubLyricsProvider) Lookup(context.Context, lyrics.Track) (lyrics.Document, error) {
	return p.doc, nil
}

// TestLyricsOffsetPreferenceKeepsAPITimestampsRaw locks the canonical single-source
// LyricsOffsetSeconds contract: the backend persists and returns offsetSeconds as a user
// preference, while GET /api/lyrics and POST /api/lyrics/import always return raw provider
// timestamps (Offset: 0). The frontend LyricsPanel applies offsetSeconds exactly once
// across synced focus, word highlight, click-to-seek, imported lyrics, and romanization.
func TestLyricsOffsetPreferenceKeepsAPITimestampsRaw(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	rawStart := 10 * time.Second
	rawSecondWord := 10500 * time.Millisecond
	b.Lyrics = lyrics.New([]lyrics.Provider{stubLyricsProvider{
		id: "lrclib",
		doc: lyrics.Document{
			Plain: "Hello world",
			Lines: []lyrics.Line{{
				Start: rawStart,
				Text:  "Hello world",
				Words: []lyrics.Word{
					{Text: "Hello", Start: rawStart},
					{Text: "world", Start: rawSecondWord},
				},
			}},
		},
	}}, lyrics.Config{Priority: []string{"lrclib"}})

	h := b.Handler(nil)
	request := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}

	for _, offset := range []int{5, -4} {
		prefsBody, _ := json.Marshal(map[string]any{
			"providers":     []string{"lrclib"},
			"disabled":      map[string]bool{},
			"preferWords":   true,
			"offsetSeconds": offset,
		})
		w := request("PUT", "/api/lyrics/preferences", string(prefsBody))
		if w.Code != 200 {
			t.Fatalf("PUT preferences offset=%d failed: %d %s", offset, w.Code, w.Body.String())
		}
		var prefResp struct {
			OffsetSeconds int `json:"offsetSeconds"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &prefResp); err != nil || prefResp.OffsetSeconds != offset {
			t.Fatalf("expected PUT offsetSeconds=%d, got %+v err=%v", offset, prefResp, err)
		}

		w = request("GET", "/api/lyrics/preferences", "")
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &prefResp) != nil || prefResp.OffsetSeconds != offset {
			t.Fatalf("expected GET offsetSeconds=%d, got %d %s", offset, w.Code, w.Body.String())
		}

		w = request("GET", "/api/lyrics?id=abc12345678&title=Fixture&artist=Artist", "")
		if w.Code != 200 {
			t.Fatalf("GET /api/lyrics offset=%d failed: %d %s", offset, w.Code, w.Body.String())
		}
		var resp struct {
			Document lyrics.Document `json:"document"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatal(err)
		}
		if len(resp.Document.Lines) != 1 || len(resp.Document.Lines[0].Words) != 2 {
			t.Fatalf("unexpected lyrics payload: %+v", resp.Document)
		}
		if resp.Document.Lines[0].Start != rawStart {
			t.Fatalf("offset=%d shifted line start: got %v want raw %v", offset, resp.Document.Lines[0].Start, rawStart)
		}
		if resp.Document.Lines[0].Words[0].Start != rawStart || resp.Document.Lines[0].Words[1].Start != rawSecondWord {
			t.Fatalf("offset=%d shifted word starts: got %+v want raw %v/%v", offset, resp.Document.Lines[0].Words, rawStart, rawSecondWord)
		}
	}

	// Local lyrics import route has been removed.
	w := request("POST", "/api/lyrics/import?filename=fixture.lrc", "[00:10.00]Hello world")
	if w.Code != http.StatusNotFound {
		t.Fatalf("expected POST /api/lyrics/import to be removed (404), got %d %s", w.Code, w.Body.String())
	}
}

func TestLyricsRomanizeAndTranslationEnabledPreferencesPersist(t *testing.T) {
	dir := t.TempDir()
	b, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	h := b.Handler(nil)
	request := func(method, path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	w := request("PUT", "/api/lyrics/preferences", `{"providers":["lrclib","youtube-music"],"disabled":{},"preferWords":true,"offsetSeconds":0,"blurInactive":false,"romanizeEnabled":true,"translationEnabled":true}`)
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"romanizeEnabled":true`) || !strings.Contains(w.Body.String(), `"translationEnabled":true`) {
		t.Fatalf("PUT lyrics toggles failed: %d %s", w.Code, w.Body.String())
	}
	reopened, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	snap := reopened.featureSnapshot()
	if !snap.LyricsRomanizeEnabled || !snap.LyricsTranslationEnabled || snap.LyricsBlurInactive {
		t.Fatalf("lyrics toggles did not persist: %+v", snap)
	}
}
