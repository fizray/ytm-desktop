package app

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"ytmusic-desktop/internal/store"
)

func TestBackupIncludesPreferencesAndRejectsInvalidBeforeMutation(t *testing.T) {
	b, e := New(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	h := b.Handler(nil)
	req := httptest.NewRequest(http.MethodGet, "/api/backup", nil)
	req.Header.Set("X-YTM-Client", "desktop")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	var bundle map[string]any
	if e = json.Unmarshal(w.Body.Bytes(), &bundle); e != nil {
		t.Fatal(e)
	}
	if bundle["features"] == nil {
		t.Fatal("backup omits preferences")
	}
	bad := `{"version":1,"state":{"version":1,"queue":[],"index":-1,"volume":0.7,"quality":"highest"},"listeningHistory":{"version":999,"events":[]},"features":{"version":1,"hiddenShelves":[],"theme":"system","font":"system","playerMode":"full","language":"id","crossfadeSeconds":0,"audioCacheBytes":1048576,"imageCacheBytes":1048576}}`
	put := httptest.NewRequest(http.MethodPost, "/api/backup", strings.NewReader(bad))
	put.Header.Set("X-YTM-Client", "desktop")
	out := httptest.NewRecorder()
	h.ServeHTTP(out, put)
	if out.Code != 400 {
		t.Fatalf("invalid backup status=%d body=%s", out.Code, out.Body.String())
	}
	state, e := b.Store.State()
	if e != nil || state.Index != -1 {
		t.Fatal("invalid backup altered state")
	}
}

func TestBackupRoundTripsArtworkAndSearchHistoryAndPreservesLegacyMissingGroups(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	h := b.Handler(nil)
	request := func(method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		return w
	}
	setArtwork := func(providers string, genre bool) {
		w := request("PUT", "/api/artwork/preferences", `{"providers":["`+providers+`"],"disabled":{},"disableOnMetered":true,"metered":true,"storefront":"gb","genreEnabled":`+map[bool]string{true: "true", false: "false"}[genre]+`}`)
		if w.Code != 200 {
			t.Fatalf("set artwork preferences: %d %s", w.Code, w.Body.String())
		}
	}
	setArtwork("itunes", true)
	if w := request("PUT", "/api/artwork/signature", `{"baseUrl":"https://signature.example/api","apiKey":"signature-private-key"}`); w.Code != 200 {
		t.Fatalf("configure signature API: %d %s", w.Code, w.Body.String())
	}
	b.recordSearch("saved query")
	if err = b.LocalHistory.Record(store.ListeningEvent{SessionID: "session-a", TrackID: "track-a", Title: "Saved song", Artist: "Artist", StartedAt: time.Now().UTC(), DurationSeconds: 42}); err != nil {
		t.Fatal(err)
	}
	if err = b.AppleMusic.ConfigureToken("apple-private-token"); err != nil {
		t.Fatal(err)
	}
	if err = b.Store.SaveSecret("artwork-signature", "signature-private-key"); err != nil {
		t.Fatal(err)
	}
	export := request("GET", "/api/backup", "")
	if export.Code != 200 {
		t.Fatalf("export: %d %s", export.Code, export.Body.String())
	}
	if strings.Contains(export.Body.String(), "apple-private-token") || strings.Contains(export.Body.String(), "signature-private-key") {
		t.Fatal("backup exported a provider secret")
	}
	var bundle map[string]json.RawMessage
	if err = json.Unmarshal(export.Body.Bytes(), &bundle); err != nil {
		t.Fatal(err)
	}
	if bundle["artworkPreferences"] == nil || bundle["searchHistory"] == nil {
		t.Fatal("backup omits artwork preferences or search history")
	}
	setArtwork("spotify", false)
	if w := request("PUT", "/api/artwork/signature", `{"baseUrl":"https://other.example/api","apiKey":"new-private-key"}`); w.Code != 200 {
		t.Fatalf("change signature API: %d %s", w.Code, w.Body.String())
	}
	b.recordSearch("changed query")
	importBody, _ := json.Marshal(bundle)
	if w := request("POST", "/api/backup", string(importBody)); w.Code != 200 {
		t.Fatalf("import: %d %s", w.Code, w.Body.String())
	}
	art := request("GET", "/api/artwork/preferences", "")
	if !strings.Contains(art.Body.String(), `"providers":["itunes"]`) || !strings.Contains(art.Body.String(), `"genreEnabled":true`) || !strings.Contains(art.Body.String(), `"baseUrl":"https://signature.example/api"`) {
		t.Fatalf("artwork preferences not restored: %s", art.Body.String())
	}
	var retainedSecret string
	if err = b.Store.LoadSecret("artwork-signature", &retainedSecret); err != nil || retainedSecret != "new-private-key" || !b.AppleMusic.Configured() {
		t.Fatalf("backup changed or cleared provider secrets: %q %v", retainedSecret, err)
	}
	search := request("GET", "/api/search-history", "")
	if search.Body.String() != `["saved query"]`+"\n" {
		t.Fatalf("search history not restored: %s", search.Body.String())
	}
	listening := request("GET", "/api/listening", "")
	if !strings.Contains(listening.Body.String(), "Saved song") {
		t.Fatalf("listening history not restored: %s", listening.Body.String())
	}
	var legacy map[string]json.RawMessage
	_ = json.Unmarshal(importBody, &legacy)
	delete(legacy, "artworkPreferences")
	delete(legacy, "searchHistory")
	var oldFeatures map[string]any
	_ = json.Unmarshal(legacy["features"], &oldFeatures)
	oldFeatures["theme"] = "dark"
	legacy["features"], _ = json.Marshal(oldFeatures)
	oldBody, _ := json.Marshal(legacy)
	if w := request("POST", "/api/backup", string(oldBody)); w.Code != 200 {
		t.Fatalf("legacy import: %d %s", w.Code, w.Body.String())
	}
	art = request("GET", "/api/artwork/preferences", "")
	search = request("GET", "/api/search-history", "")
	if !strings.Contains(art.Body.String(), `"providers":["itunes"]`) || search.Body.String() != `["saved query"]`+"\n" {
		t.Fatalf("legacy backup reset absent groups: artwork=%s search=%s", art.Body.String(), search.Body.String())
	}
	var sidecar ArtworkPreferences
	if err = b.Store.Read("artwork-preferences.json", &sidecar); err != nil || sidecar.Storefront != "gb" {
		t.Fatalf("artwork sidecar was not persisted: %+v %v", sidecar, err)
	}
}
