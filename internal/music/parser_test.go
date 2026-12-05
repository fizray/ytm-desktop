package music

import (
	"context"
	"encoding/json"
	"testing"
	"ytmusic-desktop/internal/model"
)

func TestPlaylistPagePreservesDistinctOccurrences(t *testing.T) {
	row := func(set string) any {
		return map[string]any{"musicResponsiveListItemRenderer": map[string]any{"flexColumns": []any{map[string]any{"musicResponsiveListItemFlexColumnRenderer": map[string]any{"text": map[string]any{"runs": []any{map[string]any{"text": "Repeated song", "navigationEndpoint": map[string]any{"watchEndpoint": map[string]any{"videoId": "abcdefghijk"}}}}}}}}, "playlistItemData": map[string]any{"videoId": "abcdefghijk", "playlistSetVideoId": set}}}
	}
	data := map[string]any{"musicPlaylistShelfRenderer": map[string]any{"contents": []any{row("occurrence-one"), row("occurrence-two")}}}
	got := ParsePage(data, "Playlist", true)
	if len(got.Items) != 2 || got.Items[0].SetVideoID != "occurrence-one" || got.Items[1].SetVideoID != "occurrence-two" {
		t.Fatalf("playlist occurrences collapsed: %+v", got.Items)
	}
}

func TestResponsiveSongKeepsAlbumFromSeparateColumn(t *testing.T) {
	var raw any
	if err := json.Unmarshal([]byte(`{"flexColumns":[{"musicResponsiveListItemFlexColumnRenderer":{"text":{"runs":[{"text":"Song title","navigationEndpoint":{"watchEndpoint":{"videoId":"abcdefghijk"}}}]}}},{"musicResponsiveListItemFlexColumnRenderer":{"text":{"runs":[{"text":"Artist","navigationEndpoint":{"browseEndpoint":{"browseId":"UCartist","browseEndpointContextSupportedConfigs":{"browseEndpointContextMusicConfig":{"pageType":"MUSIC_PAGE_TYPE_ARTIST"}}}}}]}}},{"musicResponsiveListItemFlexColumnRenderer":{"text":{"runs":[{"text":"Album title","navigationEndpoint":{"browseEndpoint":{"browseId":"MPRE_album","browseEndpointContextSupportedConfigs":{"browseEndpointContextMusicConfig":{"pageType":"MUSIC_PAGE_TYPE_ALBUM"}}}}}]}}}]}`), &raw); err != nil {
		t.Fatal(err)
	}
	got := parseItem(raw, true)
	if got.ID != "abcdefghijk" || got.Kind != "song" || got.Artist != "Artist" || got.Album != "Album title" {
		t.Fatalf("lost separate album column: %+v", got)
	}
}

func TestArtistShelfKeepsScopedBrowseEndpointAndParams(t *testing.T) {
	var data any
	if err := json.Unmarshal([]byte(`{"contents":[{"musicCarouselShelfRenderer":{"header":{"musicCarouselShelfBasicHeaderRenderer":{"title":{"simpleText":"Albums"},"moreContentButton":{"buttonRenderer":{"navigationEndpoint":{"browseEndpoint":{"browseId":"FEmusic_artist_albums","params":"discography+token/="}}}}}},"contents":[{"musicTwoRowItemRenderer":{"title":{"simpleText":"One album"},"navigationEndpoint":{"browseEndpoint":{"browseId":"MPREalbum"}}}}]}}]}`), &data); err != nil {
		t.Fatal(err)
	}
	page := ParsePage(data, "Artist", false)
	if len(page.Shelves) != 1 || page.Shelves[0].BrowseID != "FEmusic_artist_albums" || page.Shelves[0].Params != "discography+token/=" || page.Shelves[0].Items[0].BrowseID != "MPREalbum" {
		t.Fatalf("lost shelf or used item navigation: %+v", page)
	}
}

func TestSongIdentityDoesNotBecomeArtist(t *testing.T) {
	const fixture = `{"contents":[{"musicShelfRenderer":{"title":{"runs":[{"text":"Songs"}]},"contents":[{"musicResponsiveListItemRenderer":{"flexColumns":[{"musicResponsiveListItemFlexColumnRenderer":{"text":{"runs":[{"text":"A song","navigationEndpoint":{"watchEndpoint":{"videoId":"abcdefghijk"}}}]}}},{"musicResponsiveListItemFlexColumnRenderer":{"text":{"runs":[{"text":"An artist","navigationEndpoint":{"browseEndpoint":{"browseId":"UCARTIST","browseEndpointContextSupportedConfigs":{"browseEndpointContextMusicConfig":{"pageType":"MUSIC_PAGE_TYPE_ARTIST"}}}}}]}}}],"fixedColumns":[{"musicResponsiveListItemFixedColumnRenderer":{"text":{"simpleText":"3:42"}}}]}}]}}]}`
	var data any
	if e := json.Unmarshal([]byte(fixture), &data); e != nil {
		t.Fatal(e)
	}
	p := ParsePage(data, "Search", false)
	if len(p.Items) != 1 || p.Items[0].Kind != "song" || p.Items[0].ID != "abcdefghijk" || p.Items[0].Duration != 222 {
		t.Fatalf("parse %+v", p)
	}
}

func TestAvailableTrackMetadataAndAudioCounterpartMatch(t *testing.T) {
	raw := map[string]any{"musicVideoType": "MUSIC_VIDEO_TYPE_OMV", "yearText": map[string]any{"simpleText": "Released 2021"}, "viewCountText": map[string]any{"simpleText": "1.2M views"}, "likeCount": int64(5500), "commentCountText": map[string]any{"simpleText": "2,345 comments"}, "navigationEndpoint": map[string]any{"watchEndpoint": map[string]any{"videoId": "videovid123"}}, "title": map[string]any{"simpleText": "Let Down"}, "subtitle": map[string]any{"simpleText": "Radiohead"}}
	item := parseItem(raw, false)
	if item.MusicVideoType != "MUSIC_VIDEO_TYPE_OMV" || item.Year != 2021 || item.ViewCount == nil || *item.ViewCount != 1200000 || item.LikeCount == nil || *item.LikeCount != 5500 || item.CommentCount == nil || *item.CommentCount != 2345 {
		t.Fatalf("metadata wasn't parsed: %+v", item)
	}
	original := model.Item{ID: "videovid123", Title: "Let Down", Artist: "Radiohead", Duration: 300, MusicVideoType: "MUSIC_VIDEO_TYPE_OMV", Kind: "song"}
	candidate, ok := FindAudioCounterpart(original, []model.Item{{ID: "audioid12345", Title: "Let Down", Artist: "Radiohead", Duration: 301, Kind: "song", MusicVideoType: "MUSIC_VIDEO_TYPE_ATV"}})
	if !ok || candidate.ID != "audioid12345" || candidate.AudioCounterpartID != "audioid12345" {
		t.Fatalf("audio counterpart match failed: %+v", candidate)
	}
	fallback, found, e := SearchAudioCounterpart(context.Background(), original, func(context.Context, string) ([]model.Item, error) {
		return []model.Item{{ID: "videovid123", Title: "Let Down", Artist: "Radiohead", Duration: 300, Kind: "song"}}, nil
	})
	if e != nil || found || fallback.ID != original.ID {
		t.Fatalf("wrong recording was selected: %+v %v", fallback, e)
	}
}
func TestRangeBoundaries(t *testing.T) {
	cases := []struct {
		value              string
		length, start, end int64
		bad                bool
	}{{"bytes=0-", 100, 0, 99, false}, {"bytes=20-200", 100, 20, 99, false}, {"bytes=-20", 100, 80, 99, false}, {"bytes=100-", 100, 0, 0, true}, {"bytes=0-1,4-8", 100, 0, 0, true}, {"bytes=5-2", 100, 0, 0, true}}
	for _, c := range cases {
		s, e, err := parseRange(c.value, c.length)
		if (err != nil) != c.bad || err == nil && (s != c.start || e != c.end) {
			t.Errorf("%s: %d-%d %v", c.value, s, e, err)
		}
	}
}

func TestAlbumNavigationBeatsOverlayPlayback(t *testing.T) {
	raw := map[string]any{"musicTwoRowItemRenderer": map[string]any{"title": map[string]any{"simpleText": "An album"}, "navigationEndpoint": map[string]any{"browseEndpoint": map[string]any{"browseId": "MPRE_album"}}, "overlay": map[string]any{"watchEndpoint": map[string]any{"videoId": "abcdefghijk"}}}}
	p := ParsePage(raw, "Album", false)
	if len(p.Items) != 1 || p.Items[0].Kind != "album" || p.Items[0].ID != "MPRE_album" {
		t.Fatalf("album became a song: %+v", p.Items)
	}
}
func TestRadioPanelParsing(t *testing.T) {
	var data any
	_ = json.Unmarshal([]byte(`{"playlistPanelRenderer":{"contents":[{"playlistPanelVideoRenderer":{"videoId":"abcdefghijk","title":{"simpleText":"Next song"},"longBylineText":{"simpleText":"Artist"},"lengthText":{"simpleText":"4:05"}}}]}}`), &data)
	p := ParsePage(data, "Radio", false)
	if len(p.Items) != 1 || p.Items[0].Duration != 245 || p.Items[0].Kind != "song" {
		t.Fatalf("missing radio items: %+v", p)
	}
}

func TestContinuationFromBothResponseShapes(t *testing.T) {
	for _, fixture := range []string{`{"continuations":[{"nextContinuationData":{"continuation":"next-token"}}]}`, `{"contents":[{"continuationItemRenderer":{"continuationEndpoint":{"continuationCommand":{"token":"next-token"}}}}]}`} {
		var data any
		_ = json.Unmarshal([]byte(fixture), &data)
		if p := ParsePage(data, "Page", false); p.Continuation != "next-token" {
			t.Fatalf("missing continuation for %s", fixture)
		}
	}
}

func TestHomeSongMetadataAndToggleLike(t *testing.T) {
	const fixture = `{"musicTwoRowItemRenderer":{"title":{"runs":[{"text":"5X","navigationEndpoint":{"watchEndpoint":{"videoId":"abcdefghijk"}}}]},"subtitle":{"runs":[{"text":"Song"},{"text":" • "},{"text":"Don Toliver","navigationEndpoint":{"browseEndpoint":{"browseId":"UCartist","browseEndpointContextSupportedConfigs":{"browseEndpointContextMusicConfig":{"pageType":"MUSIC_PAGE_TYPE_ARTIST"}}}}},{"text":" • "},{"text":"Album","navigationEndpoint":{"browseEndpoint":{"browseId":"MPRE_album","browseEndpointContextSupportedConfigs":{"browseEndpointContextMusicConfig":{"pageType":"MUSIC_PAGE_TYPE_ALBUM"}}}}}]},"menu":{"menuRenderer":{"items":[{"toggleMenuServiceItemRenderer":{"defaultServiceEndpoint":{"likeEndpoint":{"status":"INDIFFERENT","target":{"videoId":"abcdefghijk"}}}}}]}}}}`
	var raw any
	if err := json.Unmarshal([]byte(fixture), &raw); err != nil {
		t.Fatal(err)
	}
	p := ParsePage(raw, "Home", true)
	if len(p.Items) != 1 {
		t.Fatal(p)
	}
	i := p.Items[0]
	if i.Artist != "Don Toliver" || i.Album != "Album" || !i.Liked {
		t.Fatalf("bad song metadata: %+v", i)
	}
}

func TestUnlinkedHomeSongSubtitle(t *testing.T) {
	for _, sep := range []string{" • ", " · "} {
		raw := map[string]any{"title": map[string]any{"simpleText": "5X"}, "subtitle": map[string]any{"simpleText": "Song" + sep + "Don Toliver" + sep + "2:12"}, "navigationEndpoint": map[string]any{"watchEndpoint": map[string]any{"videoId": "abcdefghijk"}}}
		i := parseItem(raw, false)
		if i.Artist != "Don Toliver" || i.Duration != 132 {
			t.Fatalf("bad fallback metadata: %+v", i)
		}
	}
}

func TestTrackLikeStatusIsScopedToRequestedVideo(t *testing.T) {
	for _, status := range []string{"LIKE", "INDIFFERENT"} {
		var raw any
		fixture := `{"contents":[{"playlistPanelVideoRenderer":{"videoId":"other_video","menu":{"likeStatus":"LIKE"}}},{"playlistPanelVideoRenderer":{"videoId":"abcdefghijk","menu":{"toggleMenuServiceItemRenderer":{"defaultServiceEndpoint":{"likeEndpoint":{"status":"` + status + `"}}}}}}]}`
		_ = json.Unmarshal([]byte(fixture), &raw)
		liked, known := ParseTrackLike(raw, "abcdefghijk")
		if !known || liked != (status == "INDIFFERENT") {
			t.Fatalf("%s: %v %v", status, liked, known)
		}
		if _, known := ParseTrackLike(raw, "missing____"); known {
			t.Fatal("borrowed another video's like")
		}
	}
}

func TestHomeTwoRowCoverUsesThumbnailRenderer(t *testing.T) {
	var raw any
	const fixture = `{"musicTwoRowItemRenderer":{"title":{"simpleText":"Home song"},"navigationEndpoint":{"watchEndpoint":{"videoId":"abcdefghijk"}},"thumbnailRenderer":{"musicThumbnailRenderer":{"thumbnail":{"thumbnails":[{"url":"https://lh3.googleusercontent.com/cover-small","width":60},{"url":"https://lh3.googleusercontent.com/cover-large","width":544}]}}},"menu":{"thumbnail":{"thumbnails":[{"url":"https://example.com/unrelated-menu-image"}]}}}}`
	if err := json.Unmarshal([]byte(fixture), &raw); err != nil {
		t.Fatal(err)
	}
	p := ParsePage(raw, "Home", false)
	if len(p.Items) != 1 || p.Items[0].Thumbnail != "https://lh3.googleusercontent.com/cover-large" {
		t.Fatalf("missing/wrong Home cover: %+v", p.Items)
	}
	if p.Shelves[0].Items[0].Thumbnail != p.Items[0].Thumbnail {
		t.Fatal("shelf lost cover")
	}
}

func TestParseSuggestionsDeduplicatesRendererText(t *testing.T) {
	raw := map[string]any{"contents": []any{map[string]any{"searchSuggestionRenderer": map[string]any{"suggestion": map[string]any{"runs": []any{map[string]any{"text": "radiohead"}}}}}, map[string]any{"searchSuggestionRenderer": map[string]any{"suggestion": map[string]any{"simpleText": "radiohead"}}}}}
	got := ParseSuggestions(raw)
	if len(got) != 1 || got[0] != "radiohead" {
		t.Fatalf("suggestions=%v", got)
	}
}

func TestPlaylistItemOwnershipAndCapabilityParsing(t *testing.T) {
	const fixture = `{
		"contents": [{
			"gridRenderer": {
				"items": [
					{
						"musicTwoRowItemRenderer": {
							"title": {"simpleText": "My Owned Playlist"},
							"subtitle": {"simpleText": "Playlist • You"},
							"navigationEndpoint": {"browseEndpoint": {"browseId": "VLPL_OWNED", "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_PLAYLIST"}}}},
							"menu": {"menuRenderer": {"items": [
								{"menuNavigationItemRenderer": {"text": {"runs": [{"text": "Edit playlist"}]}, "icon": {"iconType": "EDIT"}, "navigationEndpoint": {"playlistEditorEndpoint": {"playlistId": "PL_OWNED"}}}},
								{"menuServiceItemRenderer": {"text": {"runs": [{"text": "Delete playlist"}]}, "icon": {"iconType": "DELETE"}, "serviceEndpoint": {"deletePlaylistEndpoint": {"playlistId": "PL_OWNED"}}}}
							]}}
						}
					},
					{
						"musicTwoRowItemRenderer": {
							"title": {"simpleText": "Curated Read-Only Playlist"},
							"subtitle": {"simpleText": "Playlist • YouTube Music"},
							"navigationEndpoint": {"browseEndpoint": {"browseId": "VLRDCLAK5uy_readonly", "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_PLAYLIST"}}}},
							"menu": {"menuRenderer": {"items": [
								{"toggleMenuServiceItemRenderer": {"defaultServiceEndpoint": {"likeEndpoint": {"status": "INDIFFERENT", "target": {"playlistId": "RDCLAK5uy_readonly"}}}}},
								{"menuNavigationItemRenderer": {"text": {"runs": [{"text": "Share"}]}, "icon": {"iconType": "SHARE"}}}
							]}}
						}
					},
					{
						"musicTwoRowItemRenderer": {
							"title": {"simpleText": "Bare Unknown Playlist"},
							"subtitle": {"simpleText": "Playlist"},
							"navigationEndpoint": {"browseEndpoint": {"browseId": "VLPL_UNKNOWN", "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_PLAYLIST"}}}}
						}
					}
				]
			}
		}]
	}`
	var data any
	if err := json.Unmarshal([]byte(fixture), &data); err != nil {
		t.Fatal(err)
	}
	page := ParsePage(data, "Library", true)
	if len(page.Items) != 3 {
		t.Fatalf("expected 3 playlist items, got %+v", page.Items)
	}

	owned := page.Items[0]
	if owned.Kind != "playlist" || owned.Editable == nil || !*owned.Editable || owned.CanReorder == nil || !*owned.CanReorder || owned.CanDelete == nil || !*owned.CanDelete {
		t.Fatalf("owned playlist item mismatch: %+v", owned)
	}

	ro := page.Items[1]
	if ro.Kind != "playlist" || ro.Editable == nil || *ro.Editable || ro.CanReorder == nil || *ro.CanReorder || ro.CanDelete == nil || *ro.CanDelete {
		t.Fatalf("read-only playlist item should have explicit false: %+v", ro)
	}

	unk := page.Items[2]
	if unk.Kind != "playlist" || unk.Editable != nil || unk.CanReorder != nil || unk.CanDelete != nil {
		t.Fatalf("unknown playlist item should have nil capabilities: %+v", unk)
	}
}

func TestPlaylistPanelAndItemBrowseIDExtraction(t *testing.T) {
	const panelFixture = `{
		"playlistPanelRenderer": {
			"contents": [{
				"playlistPanelVideoRenderer": {
					"videoId": "lesalpx1234",
					"title": {"runs": [{"text": "LesAlpx"}]},
					"longBylineText": {
						"runs": [
							{"text": "Floating Points", "navigationEndpoint": {"browseEndpoint": {"browseId": "UC_FP", "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_ARTIST"}}}}},
							{"text": " • "},
							{"text": "Crush", "navigationEndpoint": {"browseEndpoint": {"browseId": "MPREb_CRUSH", "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_ALBUM"}}}}},
							{"text": " • "},
							{"text": "2019"}
						]
					},
					"lengthText": {"simpleText": "4:43"}
				}
			}]
		}
	}`
	var panelData any
	if err := json.Unmarshal([]byte(panelFixture), &panelData); err != nil {
		t.Fatal(err)
	}
	page := ParsePage(panelData, "Radio", false)
	if len(page.Items) != 1 {
		t.Fatalf("expected 1 panel item, got %+v", page.Items)
	}
	it := page.Items[0]
	if it.Artist != "Floating Points" || it.ArtistBrowseID != "UC_FP" || it.Album != "Crush" || it.AlbumBrowseID != "MPREb_CRUSH" || it.Year != 2019 {
		t.Fatalf("panel metadata mismatch: %+v", it)
	}

	const twoRowMenuFixture = `{
		"musicTwoRowItemRenderer": {
			"title": {"runs": [{"text": "Original Me", "navigationEndpoint": {"watchEndpoint": {"videoId": "origme12345"}}}]},
			"subtitle": {"runs": [{"text": "Sān-Z, HOYO-MiX"}]},
			"menu": {
				"menuRenderer": {
					"items": [
						{"menuNavigationItemRenderer": {"text": {"runs": [{"text": "Go to artist"}]}, "navigationEndpoint": {"browseEndpoint": {"browseId": "UC_SANZ", "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_ARTIST"}}}}}},
						{"menuNavigationItemRenderer": {"text": {"runs": [{"text": "Go to album"}]}, "navigationEndpoint": {"browseEndpoint": {"browseId": "MPREb_LYRA", "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_ALBUM"}}}}}}
					]
				}
			}
		}
	}`
	var twoRowData any
	if err := json.Unmarshal([]byte(twoRowMenuFixture), &twoRowData); err != nil {
		t.Fatal(err)
	}
	homePage := ParsePage(twoRowData, "Home", true)
	if len(homePage.Items) != 1 {
		t.Fatalf("expected 1 home item, got %+v", homePage.Items)
	}
	hi := homePage.Items[0]
	if hi.ArtistBrowseID != "UC_SANZ" || hi.AlbumBrowseID != "MPREb_LYRA" {
		t.Fatalf("two-row menu browse IDs missing: %+v", hi)
	}
}
