package app

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"ytmusic-desktop/internal/music"
)

func TestPlaylistReorderRequiresExplicitDistinctOccurrences(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	b.Music.SetSession(music.Session{Cookies: "SAPISID=fixture"})
	calls := 0
	status := "STATUS_SUCCEEDED"
	var payload map[string]any
	b.Music.HTTP = &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Fatal(err)
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(`{"status":"` + status + `"}`))}, nil
	})}
	h := b.Handler(nil)
	request := func(body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("POST", "/api/playlist/reorder", strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	for _, body := range []string{
		`{"playlistId":"VLPLfixture","setVideoId":"set-one"}`,
		`{"playlistId":"VLPLfixture","setVideoId":"set-one","beforeSetVideoId":"set-one"}`,
		`{"playlistId":"VLPLfixture","setVideoId":" ","beforeSetVideoId":""}`,
		`{"playlistId":"VLPLfixture","setVideoId":"set-one","beforeSetVideoId":"bad\nvalue"}`,
	} {
		if w := request(body); w.Code != 400 || calls != 0 {
			t.Fatalf("invalid reorder reached service: %d calls=%d %s", w.Code, calls, w.Body.String())
		}
	}
	for _, before := range []string{"set-two", ""} {
		body, _ := json.Marshal(map[string]string{"playlistId": "VLPLfixture", "setVideoId": "set-one", "beforeSetVideoId": before})
		w := request(string(body))
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
		actions := payload["actions"].([]any)
		action := actions[0].(map[string]any)
		if payload["playlistId"] != "PLfixture" || action["action"] != "ACTION_MOVE_VIDEO_BEFORE" || action["setVideoId"] != "set-one" {
			t.Fatal(payload)
		}
		value, exists := action["movedSetVideoIdSuccessor"]
		if before == "" && exists || before != "" && value != before {
			t.Fatal(action)
		}
	}
	status = "STATUS_FAILED"
	if w := request(`{"playlistId":"VLPLfixture","setVideoId":"set-one","beforeSetVideoId":"set-two"}`); w.Code != 502 {
		t.Fatal("HTTP 200 failure became success", w.Code, w.Body.String())
	}
}
