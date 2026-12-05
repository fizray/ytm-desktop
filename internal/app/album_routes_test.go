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

func TestAlbumLibraryResolvesBrowseTargetAndConfirmsReadback(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	b.Music.SetSession(music.Session{Cookies: "SAPISID=fixture"})
	saved := false
	var calls []string
	b.Music.HTTP = &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
		var payload map[string]any
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Fatal(err)
		}
		endpoint := strings.Split(strings.TrimPrefix(r.URL.Path, "/youtubei/v1/"), "?")[0]
		calls = append(calls, endpoint)
		var response string
		if endpoint == "browse" {
			status := "LIKE"
			if saved {
				status = "INDIFFERENT"
			}
			response = `{"header":{"musicDetailHeaderRenderer":{"menu":{"toggleMenuServiceItemRenderer":{"defaultServiceEndpoint":{"likeEndpoint":{"status":"` + status + `","target":{"playlistId":"OLAK5uy_fixture"}}}}}}}}`
		} else {
			target, _ := payload["target"].(map[string]any)
			if target["playlistId"] != "OLAK5uy_fixture" {
				t.Errorf("wrong album mutation target: %v", payload)
			}
			saved = endpoint == "like/like"
			response = `{"responseContext":{}}`
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(response))}, nil
	})}
	for _, want := range []bool{true, false} {
		body, _ := json.Marshal(map[string]any{"browseId": "MPREfixture", "saved": want})
		r := httptest.NewRequest("POST", "/api/album/library", strings.NewReader(string(body)))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		b.Handler(nil).ServeHTTP(w, r)
		var result struct {
			Confirmed bool `json:"confirmed"`
			Saved     bool `json:"saved"`
		}
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil || w.Code != 200 || !result.Confirmed || result.Saved != want {
			t.Fatalf("album change not confirmed: %d %s %v", w.Code, w.Body.String(), err)
		}
	}
	if strings.Join(calls, ",") != "browse,like/like,browse,browse,like/removelike,browse" {
		t.Fatal(calls)
	}
}

func TestAlbumLibraryDoesNotInventConfirmation(t *testing.T) {
	for _, readback := range []string{
		`{}`,
		`{"header":{"musicDetailHeaderRenderer":{"menu":{"toggleMenuServiceItemRenderer":{"defaultServiceEndpoint":{"likeEndpoint":{"status":"LIKE","target":{"playlistId":"OLAK5uy_fixture"}}}}}}}}`,
		`{"header":{"musicDetailHeaderRenderer":{"menu":{"toggleMenuServiceItemRenderer":{"defaultServiceEndpoint":{"likeEndpoint":{"status":"INDIFFERENT","target":{"playlistId":"OLAK5uy_other"}}}}}}}}`,
	} {
		b, err := New(t.TempDir())
		if err != nil {
			t.Fatal(err)
		}
		b.Music.SetSession(music.Session{Cookies: "SAPISID=fixture"})
		browses := 0
		mutations := 0
		b.Music.HTTP = &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
			response := `{"responseContext":{}}`
			if strings.Contains(r.URL.Path, "/browse") {
				browses++
				response = `{"header":{"musicDetailHeaderRenderer":{"menu":{"toggleMenuServiceItemRenderer":{"defaultServiceEndpoint":{"likeEndpoint":{"status":"LIKE","target":{"playlistId":"OLAK5uy_fixture"}}}}}}}}`
				if browses > 1 {
					response = readback
				}
			} else {
				mutations++
			}
			return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(response))}, nil
		})}
		h := b.Handler(nil)
		request := func(body string) *httptest.ResponseRecorder {
			r := httptest.NewRequest("POST", "/api/album/library", strings.NewReader(body))
			r.Header.Set("X-YTM-Client", "desktop")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			return w
		}
		for _, body := range []string{`{"playlistId":"MPREfixture","saved":true}`, `{"browseId":"MPREfixture"}`} {
			if w := request(body); w.Code != 400 || mutations != 0 || browses != 0 {
				t.Fatal("invalid request reached service", w.Code, mutations, browses)
			}
		}
		w := request(`{"browseId":"MPREfixture","saved":true}`)
		if w.Code != 200 || !strings.Contains(w.Body.String(), `"confirmed":false`) || strings.Contains(w.Body.String(), `"saved":`) || mutations != 1 {
			t.Fatal(w.Code, w.Body.String(), mutations)
		}
	}
}

func TestAlbumBrowseReturnsHeaderMetadataAndEnrichedTracks(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	const fixture = `{
		"contents": {
			"twoColumnBrowseResultsRenderer": {
				"tabs": [{"tabRenderer": {"content": {"sectionListRenderer": {"contents": [{
					"musicResponsiveHeaderRenderer": {
						"title": {"runs": [{"text": "Crush"}]},
						"subtitle": {"runs": [{"text": "Album"}, {"text": " • "}, {"text": "2019"}]},
						"secondSubtitle": {"runs": [{"text": "1 song"}, {"text": " • "}, {"text": "4 minutes"}]},
						"straplineTextOne": {"runs": [{"text": "Floating Points", "navigationEndpoint": {"browseEndpoint": {"browseId": "UCHLmGIlqt6qD8JlWIlWhs0A", "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_ARTIST"}}}}}]},
						"straplineThumbnail": {"musicThumbnailRenderer": {"thumbnail": {"thumbnails": [{"url": "https://lh3.googleusercontent.com/avatar=w120-h120", "width": 120}]}}},
						"thumbnail": {"musicThumbnailRenderer": {"thumbnail": {"thumbnails": [{"url": "https://yt3.googleusercontent.com/cover=w544-h544", "width": 544}]}}},
						"buttons": [{"musicPlayButtonRenderer": {"playNavigationEndpoint": {"watchPlaylistEndpoint": {"playlistId": "OLAK5uy_crush"}}}}]
					}
				}]}}}}],
				"secondaryContents": {"sectionListRenderer": {"contents": [{
					"musicShelfRenderer": {"contents": [{
						"musicResponsiveListItemRenderer": {
							"flexColumns": [
								{"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [{"text": "Falaise", "navigationEndpoint": {"watchEndpoint": {"videoId": "xJfpOgQcq9I"}}}]}}},
								{"musicResponsiveListItemFlexColumnRenderer": {"text": {}}},
								{"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [{"text": "553K plays"}]}}}
							],
							"fixedColumns": [{"musicResponsiveListItemFixedColumnRenderer": {"text": {"runs": [{"text": "3:55"}]}}}]
						}
					}]}
				}]}}
			}
		}
	}`
	b.Music.HTTP = &http.Client{Transport: testTransport(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(fixture))}, nil
	})}
	r := httptest.NewRequest("GET", "/api/browse?id=MPREb_rUHtbYue3u3", nil)
	r.Header.Set("X-YTM-Client", "desktop")
	w := httptest.NewRecorder()
	b.Handler(nil).ServeHTTP(w, r)
	if w.Code != 200 {
		t.Fatalf("browse failed: %d %s", w.Code, w.Body.String())
	}
	body := w.Body.String()
	for _, want := range []string{
		`"title":"Crush"`,
		`"artist":"Floating Points"`,
		`"artistBrowseId":"UCHLmGIlqt6qD8JlWIlWhs0A"`,
		`"thumbnail":"https://yt3.googleusercontent.com/cover=w544-h544"`,
		`"browseId":"MPREb_rUHtbYue3u3"`,
		`"plays":"553K plays"`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("album browse JSON missing %s: %s", want, body)
		}
	}
}
