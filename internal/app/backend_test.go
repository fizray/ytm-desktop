package app

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/music"
)

func TestBrowseForwardsShelfParams(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	b.Music.HTTP = &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
		var payload map[string]any
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Error(err)
		}
		if payload["browseId"] != "FEmusic_artist_albums" || payload["params"] != "discography+token/=" {
			t.Errorf("lost shelf params: %v", payload)
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"contents":[]}`)), Header: make(http.Header)}, nil
	})}
	r := httptest.NewRequest("GET", "/api/browse?id=FEmusic_artist_albums&params=discography%2Btoken%2F%3D", nil)
	r.Header.Set("X-YTM-Client", "desktop")
	w := httptest.NewRecorder()
	b.Handler(nil).ServeHTTP(w, r)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
}

func TestAudioPreparationSelectsRecordingBeforeReporting(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	searches := 0
	b.Music.HTTP = &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
		searches++
		if !strings.Contains(r.URL.Path, "search") {
			t.Errorf("unexpected request %s", r.URL.Path)
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(`{"contents":[{"musicShelfRenderer":{"contents":[{"musicTwoRowItemRenderer":{"title":{"simpleText":"Fixture"},"subtitle":{"simpleText":"Artist"},"navigationEndpoint":{"watchEndpoint":{"videoId":"audio_____1","watchEndpointMusicSupportedConfigs":{"watchEndpointMusicConfig":{"musicVideoType":"MUSIC_VIDEO_TYPE_ATV"}}}}}}]}}]}`))}, nil
	})}
	request := func(path, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("POST", path, strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		b.Handler(nil).ServeHTTP(w, r)
		return w
	}
	body := `{"id":"video_____1","title":"Fixture","artist":"Artist","kind":"song","musicVideoType":"MUSIC_VIDEO_TYPE_OMV"}`
	if w := request("/api/playback/prepare", body); w.Code != 200 || searches != 0 || !strings.Contains(w.Body.String(), `"matched":false`) {
		t.Fatal(w.Code, w.Body.String(), searches)
	}
	b.Features.MusicOnly = true
	w := request("/api/playback/prepare", body)
	var result struct {
		Item    model.Item `json:"item"`
		Matched bool       `json:"matched"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || w.Code != 200 || !result.Matched || result.Item.ID != "audio_____1" {
		t.Fatal(w.Code, w.Body.String(), err)
	}
	if searches != 1 {
		t.Fatal("expected one bounded preparation lookup", searches)
	}
	// Reporting must never silently substitute a recording after audio starts.
	w = request("/api/playback/start", body)
	if w.Code != 200 || b.play.Track.ID != "video_____1" || searches != 1 {
		t.Fatal("report changed recording", w.Code, b.play, searches)
	}
	prepared, _ := json.Marshal(result.Item)
	w = request("/api/playback/start", string(prepared))
	if w.Code != 200 || b.play.Track.ID != "audio_____1" || searches != 1 {
		t.Fatal("prepared recording lost", w.Code, b.play, searches)
	}
	if w := request("/api/playback/prepare", `{"id":"bad","kind":"song"}`); w.Code != 400 {
		t.Fatal(w.Code)
	}
}

func TestPlaybackTickCompletesAndRecordsHeardTime(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	b.play = &playSession{ID: "fixture-session", Track: model.Item{ID: "abcdefghijk", Title: "Song", Artist: "Artist", Kind: "song", Duration: 180}, Timestamp: time.Now().Unix(), Last: time.Now().Add(-5 * time.Second), Playing: true, Excluded: true}
	h := b.Handler(nil)
	r := httptest.NewRequest("POST", "/api/playback/tick", strings.NewReader(`{"id":"fixture-session","position":5,"playing":true}`))
	r.Header.Set("X-YTM-Client", "desktop")
	w := httptest.NewRecorder()
	done := make(chan struct{})
	go func() { h.ServeHTTP(w, r); close(done) }()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("playback tick deadlocked while reading preferences")
	}
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	history := b.LocalHistory.Snapshot()
	if len(history.Events) != 1 || history.Events[0].DurationSeconds != 5 {
		t.Fatalf("heard time missing: %+v", history.Events)
	}
	for _, tc := range []struct {
		body    string
		elapsed time.Duration
		heard   int64
	}{
		{`{"id":"fixture-session","position":8,"playing":false}`, 3 * time.Second, 8},
		{`{"id":"fixture-session","position":8,"playing":true}`, 8 * time.Second, 8},
		{`{"id":"fixture-session","position":100,"playing":true}`, 2 * time.Second, 8},
		{`{"id":"fixture-session","position":101,"playing":true}`, time.Second, 9},
	} {
		b.mu.Lock()
		b.play.Last = time.Now().Add(-tc.elapsed)
		b.mu.Unlock()
		r := httptest.NewRequest("POST", "/api/playback/tick", strings.NewReader(tc.body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		done := make(chan struct{})
		go func() { h.ServeHTTP(w, r); close(done) }()
		select {
		case <-done:
		case <-time.After(time.Second):
			t.Fatal("playback transition deadlocked")
		}
		events := b.LocalHistory.Snapshot().Events
		if w.Code != 200 || len(events) != 1 || events[0].DurationSeconds != tc.heard {
			t.Fatalf("wrong heard time after %s: %d %+v", tc.body, w.Code, events)
		}
	}
}

type testTransport func(*http.Request) (*http.Response, error)

func (f testTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestLikeReadAndAccountExpiryLogout(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	h := b.Handler(nil)
	request := func(method, path string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, nil)
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := request("GET", "/api/like?id=abcdefghijk"); w.Code != 401 {
		t.Fatal(w.Code)
	}
	b.Music.SetSession(music.Session{Cookies: "SAPISID=fixture", Name: "Fixture account", Account: "fixture"})
	expire := false
	b.Music.HTTP = &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path != "/youtubei/v1/next" {
			t.Fatalf("unexpected path %s", r.URL.Path)
		}
		status, body := 200, `{"contents":[{"playlistPanelVideoRenderer":{"videoId":"abcdefghijk","menu":{"toggleMenuServiceItemRenderer":{"defaultServiceEndpoint":{"likeEndpoint":{"status":"INDIFFERENT"}}}}}}]}`
		if expire {
			status, body = 401, `{}`
		}
		return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(body)), Header: make(http.Header)}, nil
	})}
	if w := request("GET", "/api/like?id=abcdefghijk"); w.Code != 200 || !strings.Contains(w.Body.String(), `"liked":true`) {
		t.Fatal(w.Body.String())
	}
	if w := request("GET", "/api/like?id=invalid"); w.Code != 400 {
		t.Fatal(w.Code)
	}
	expire = true
	if w := request("GET", "/api/like?id=abcdefghijk"); w.Code != 502 || !b.Music.Expired() {
		t.Fatal("expiry not detected")
	}
	if w := request("GET", "/api/like?id=abcdefghijk"); w.Code != 401 {
		t.Fatal(w.Code)
	}
	s := model.DefaultState()
	s.Queue = []model.Item{{ID: "abcdefghijk", Kind: "song", Artist: "Song • Don Toliver"}}
	s.Index = 0
	if err := b.Store.Write("state.json", s); err != nil {
		t.Fatal(err)
	}
	if w := request("GET", "/api/state"); strings.Contains(w.Body.String(), "Song •") {
		t.Fatal("legacy metadata not repaired")
	}
	if w := request("POST", "/api/google/logout"); w.Code != 200 {
		t.Fatal(w.Body.String())
	}
	restored, _ := b.Store.State()
	if len(restored.Queue) != 0 || restored.Index != -1 || b.Music.Session().Cookies != "" {
		t.Fatal("logout retained account state")
	}
}

func TestPlaybackTimeRejectsSeekingAndSuspension(t *testing.T) {
	cases := []struct {
		elapsed, advanced float64
		playing           bool
		want              float64
	}{{5, 5, true, 5}, {5, 100, true, 0}, {5, -20, true, 0}, {5, 5, false, 0}, {60, 60, true, 0}, {5, 3, true, 3}}
	for _, c := range cases {
		if got := ListenedDelta(c.elapsed, c.advanced, c.playing); got != c.want {
			t.Errorf("%+v: %f", c, got)
		}
	}
}
func TestAPIRejectsCrossOriginAndKeepsSecretsPrivate(t *testing.T) {
	b, e := New(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	handler := b.Handler(nil)
	for _, origin := range []string{"", "https://attacker.example"} {
		req := httptest.NewRequest("GET", "/api/status", nil)
		if origin != "" {
			req.Header.Set("Origin", origin)
			req.Header.Set("X-YTM-Client", "desktop")
		}
		out := httptest.NewRecorder()
		handler.ServeHTTP(out, req)
		if out.Code != http.StatusForbidden {
			t.Fatalf("unexpected %d for %q", out.Code, origin)
		}
	}
	req := httptest.NewRequest("GET", "/api/status", nil)
	req.Header.Set("X-YTM-Client", "desktop")
	out := httptest.NewRecorder()
	handler.ServeHTTP(out, req)
	if out.Code != 200 {
		t.Fatal(out.Body.String())
	}
	// Non-image API routes must still require X-YTM-Client even on same-origin requests.
	sameOriginStatus := httptest.NewRequest("GET", "/api/status", nil)
	sameOriginStatus.Host = "wails.localhost"
	sameOriginStatus.Header.Set("Sec-Fetch-Site", "same-origin")
	sameOriginStatus.Header.Set("Referer", "http://wails.localhost/")
	out = httptest.NewRecorder()
	handler.ServeHTTP(out, sameOriginStatus)
	if out.Code != http.StatusForbidden {
		t.Fatalf("non-image route accepted without desktop header: %d", out.Code)
	}
	if !strings.HasPrefix(b.String(), "ytmd (") {
		t.Fatalf("unexpected Backend.String() = %q", b.String())
	}
}

func TestStatusOmitsMeteredPreferencesAndSearchNoHistory(t *testing.T) {
	dir := t.TempDir()
	b, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	b.Music.HTTP = &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"contents":[]}`)), Header: make(http.Header)}, nil
	})}
	h := b.Handler(nil)

	req := httptest.NewRequest(http.MethodGet, "/api/status", nil)
	req.Header.Set("X-YTM-Client", "desktop")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d (%s)", w.Code, w.Body.String())
	}
	if strings.Contains(w.Body.String(), "autoMetered") {
		t.Fatalf("expected autoMetered removed from /api/status, got %s", w.Body.String())
	}

	b.mu.Lock()
	b.Features.AppleMusicStorefront = "jp"
	b.mu.Unlock()

	put := httptest.NewRequest(http.MethodPut, "/api/preferences", strings.NewReader(`{"version":1,"hiddenShelves":[],"theme":"system","font":"system","playerMode":"full","language":"id","musicOnly":true,"audioCacheBytes":536870912,"imageCacheBytes":134217728}`))
	put.Header.Set("X-YTM-Client", "desktop")
	pw := httptest.NewRecorder()
	h.ServeHTTP(pw, put)
	if pw.Code != http.StatusOK {
		t.Fatalf("PUT /api/preferences = %d (%s)", pw.Code, pw.Body.String())
	}
	var prefs Features
	if err := json.Unmarshal(pw.Body.Bytes(), &prefs); err != nil {
		t.Fatal(err)
	}
	if prefs.AppleMusicStorefront != "jp" {
		t.Fatalf("omitted appleMusicStorefront was not preserved: got %q, want %q", prefs.AppleMusicStorefront, "jp")
	}

	// Retired legacy metered/signature keys from older frontend payloads must be stripped cleanly.
	legacyPut := httptest.NewRequest(http.MethodPut, "/api/preferences", strings.NewReader(`{"version":1,"hiddenShelves":[],"theme":"dark","font":"system","playerMode":"full","language":"id","audioCacheBytes":536870912,"imageCacheBytes":134217728,"artworkDisableOnMetered":false,"artworkMetered":false,"artworkMeteredMode":"auto","signatureBaseUrl":""}`))
	legacyPut.Header.Set("X-YTM-Client", "desktop")
	lw := httptest.NewRecorder()
	h.ServeHTTP(lw, legacyPut)
	if lw.Code != http.StatusOK {
		t.Fatalf("PUT /api/preferences with legacy metered/signature fields failed: %d (%s)", lw.Code, lw.Body.String())
	}

	// Truly unknown fields must still be rejected.
	badPut := httptest.NewRequest(http.MethodPut, "/api/preferences", strings.NewReader(`{"version":1,"hiddenShelves":[],"theme":"dark","font":"system","playerMode":"full","language":"id","audioCacheBytes":536870912,"imageCacheBytes":134217728,"unexpectedField":true}`))
	badPut.Header.Set("X-YTM-Client", "desktop")
	bw := httptest.NewRecorder()
	h.ServeHTTP(bw, badPut)
	if bw.Code != http.StatusBadRequest {
		t.Fatalf("PUT /api/preferences accepted unknown field: %d (%s)", bw.Code, bw.Body.String())
	}

	sreq := httptest.NewRequest(http.MethodGet, "/api/search?q=floating+points", nil)
	sreq.Header.Set("X-YTM-Client", "desktop")
	sw := httptest.NewRecorder()
	h.ServeHTTP(sw, sreq)
	if sw.Code != http.StatusOK {
		t.Fatalf("search failed: %d %s", sw.Code, sw.Body.String())
	}
	if _, statErr := os.Stat(filepath.Join(dir, "search-history.json")); !os.IsNotExist(statErr) {
		t.Fatalf("search should not create search-history.json, statErr=%v", statErr)
	}

	hreq := httptest.NewRequest(http.MethodGet, "/api/search-history", nil)
	hreq.Header.Set("X-YTM-Client", "desktop")
	hw := httptest.NewRecorder()
	h.ServeHTTP(hw, hreq)
	if hw.Code != http.StatusNotFound {
		t.Fatalf("expected /api/search-history to be removed (404), got %d", hw.Code)
	}
}

func TestPreferencesOLEDThemeAndCoverTintPersistence(t *testing.T) {
	dir := t.TempDir()
	b, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	if b.Features.CoverTint == nil || !*b.Features.CoverTint {
		t.Fatalf("default CoverTint should be true, got %v", b.Features.CoverTint)
	}
	h := b.Handler(nil)

	// Save theme="oled" and coverTint=false.
	put := httptest.NewRequest(http.MethodPut, "/api/preferences", strings.NewReader(`{"version":1,"hiddenShelves":[],"theme":"oled","coverTint":false,"font":"system","playerMode":"full","language":"en","audioCacheBytes":536870912,"imageCacheBytes":134217728}`))
	put.Header.Set("X-YTM-Client", "desktop")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, put)
	if w.Code != http.StatusOK {
		t.Fatalf("PUT oled/coverTint=false failed: %d (%s)", w.Code, w.Body.String())
	}
	var saved Features
	if err := json.Unmarshal(w.Body.Bytes(), &saved); err != nil {
		t.Fatal(err)
	}
	if saved.Theme != "oled" || saved.CoverTint == nil || *saved.CoverTint {
		t.Fatalf("unexpected saved preferences: theme=%q coverTint=%v", saved.Theme, saved.CoverTint)
	}

	// Partial update omitting coverTint must preserve false.
	partial := httptest.NewRequest(http.MethodPut, "/api/preferences", strings.NewReader(`{"version":1,"hiddenShelves":[],"theme":"oled","font":"system","playerMode":"compact","language":"en","audioCacheBytes":536870912,"imageCacheBytes":134217728}`))
	partial.Header.Set("X-YTM-Client", "desktop")
	pw := httptest.NewRecorder()
	h.ServeHTTP(pw, partial)
	if pw.Code != http.StatusOK {
		t.Fatalf("partial PUT failed: %d (%s)", pw.Code, pw.Body.String())
	}
	var afterPartial Features
	if err := json.Unmarshal(pw.Body.Bytes(), &afterPartial); err != nil {
		t.Fatal(err)
	}
	if afterPartial.Theme != "oled" || afterPartial.PlayerMode != "compact" || afterPartial.CoverTint == nil || *afterPartial.CoverTint {
		t.Fatalf("partial PUT lost coverTint=false or oled: theme=%q mode=%q coverTint=%v", afterPartial.Theme, afterPartial.PlayerMode, afterPartial.CoverTint)
	}

	// Reload from disk and verify oled + coverTint=false survived restart.
	reloaded, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Features.Theme != "oled" || reloaded.Features.CoverTint == nil || *reloaded.Features.CoverTint {
		t.Fatalf("reloaded preferences lost oled/coverTint=false: theme=%q coverTint=%v", reloaded.Features.Theme, reloaded.Features.CoverTint)
	}
}

func TestWindowControlEndpoints(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	h := b.Handler(nil)

	// Headless / --serve mode (b.Window == nil) must succeed cleanly.
	req := httptest.NewRequest(http.MethodGet, "/api/window/state", nil)
	req.Header.Set("X-YTM-Client", "desktop")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /api/window/state failed: %d", w.Code)
	}
	var state struct {
		Desktop   bool `json:"desktop"`
		Maximized bool `json:"maximized"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &state); err != nil {
		t.Fatal(err)
	}
	if state.Desktop || state.Maximized {
		t.Fatalf("expected desktop=false maximized=false when Window is nil, got %+v", state)
	}
	for _, route := range []string{"/api/window/minimize", "/api/window/toggle-maximize", "/api/window/close"} {
		post := httptest.NewRequest(http.MethodPost, route, strings.NewReader("{}"))
		post.Header.Set("X-YTM-Client", "desktop")
		pw := httptest.NewRecorder()
		h.ServeHTTP(pw, post)
		if pw.Code != http.StatusOK {
			t.Fatalf("POST %s failed with nil Window: %d", route, pw.Code)
		}
	}

	// Desktop mode with wired WindowControls invokes callbacks and reports updated state.
	var minimized, closed bool
	var maximized bool
	b.Window = &WindowControls{
		Minimise:       func() { minimized = true },
		ToggleMaximise: func() { maximized = !maximized },
		Close:          func() { closed = true },
		IsMaximised:    func() bool { return maximized },
	}

	toggle := httptest.NewRequest(http.MethodPost, "/api/window/toggle-maximize", strings.NewReader("{}"))
	toggle.Header.Set("X-YTM-Client", "desktop")
	tw := httptest.NewRecorder()
	h.ServeHTTP(tw, toggle)
	if tw.Code != http.StatusOK {
		t.Fatalf("POST /api/window/toggle-maximize failed: %d", tw.Code)
	}
	var toggleRes struct {
		OK        bool `json:"ok"`
		Maximized bool `json:"maximized"`
	}
	if err := json.Unmarshal(tw.Body.Bytes(), &toggleRes); err != nil {
		t.Fatal(err)
	}
	if !toggleRes.OK || !toggleRes.Maximized || !maximized {
		t.Fatalf("expected maximized=true after toggle, got %+v", toggleRes)
	}

	stateReq := httptest.NewRequest(http.MethodGet, "/api/window/state", nil)
	stateReq.Header.Set("X-YTM-Client", "desktop")
	sw := httptest.NewRecorder()
	h.ServeHTTP(sw, stateReq)
	if err := json.Unmarshal(sw.Body.Bytes(), &state); err != nil {
		t.Fatal(err)
	}
	if !state.Desktop || !state.Maximized {
		t.Fatalf("expected desktop=true maximized=true, got %+v", state)
	}

	minReq := httptest.NewRequest(http.MethodPost, "/api/window/minimize", strings.NewReader("{}"))
	minReq.Header.Set("X-YTM-Client", "desktop")
	mw := httptest.NewRecorder()
	h.ServeHTTP(mw, minReq)
	if !minimized {
		t.Fatal("expected Minimise callback to be invoked")
	}

	closeReq := httptest.NewRequest(http.MethodPost, "/api/window/close", strings.NewReader("{}"))
	closeReq.Header.Set("X-YTM-Client", "desktop")
	cw := httptest.NewRecorder()
	h.ServeHTTP(cw, closeReq)
	if !closed {
		t.Fatal("expected Close callback to be invoked")
	}
}
