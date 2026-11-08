package app

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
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
