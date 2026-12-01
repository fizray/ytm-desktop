package music

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestAlbumLibraryMetadataIsScopedAndKeepsKnownFalse(t *testing.T) {
	var raw map[string]any
	if err := json.Unmarshal([]byte(`{"title":{"simpleText":"Album"},"navigationEndpoint":{"browseEndpoint":{"browseId":"MPREfixture","browseEndpointContextSupportedConfigs":{"browseEndpointContextMusicConfig":{"pageType":"MUSIC_PAGE_TYPE_ALBUM"}}}},"menu":{"toggleMenuServiceItemRenderer":{"defaultServiceEndpoint":{"likeEndpoint":{"status":"LIKE","target":{"playlistId":"OLAK5uy_fixture"}}}}}}`), &raw); err != nil {
		t.Fatal(err)
	}
	item := parseItem(raw, false)
	if item.PlaylistID != "OLAK5uy_fixture" || item.LibrarySaved == nil || *item.LibrarySaved {
		t.Fatalf("lost album state %+v", item)
	}
	encoded, _ := json.Marshal(item)
	if !strings.Contains(string(encoded), `"librarySaved":false`) {
		t.Fatal(string(encoded))
	}
	page := map[string]any{"contents": raw}
	if id, saved := ParseAlbumLibraryPage(page); id != "" || saved != nil {
		t.Fatal("card/track state escaped into album header", id, saved)
	}
	page["header"] = map[string]any{"musicResponsiveHeaderRenderer": map[string]any{"menu": raw["menu"]}}
	if id, saved := ParseAlbumLibraryPage(page); id != "OLAK5uy_fixture" || saved == nil || *saved {
		t.Fatal("responsive header lost state", id, saved)
	}
	id, saved := AlbumLibraryInfo(map[string]any{"likeStatus": "LIKE", "likeEndpoint": map[string]any{"target": map[string]any{"playlistId": "OLAK5uy_fixture"}}})
	if id != "OLAK5uy_fixture" || saved != nil {
		t.Fatal("unscoped likeStatus became confirmed album status", id, saved)
	}
	ambiguous := []any{map[string]any{"likeEndpoint": map[string]any{"target": map[string]any{"playlistId": "one"}}}, map[string]any{"likeEndpoint": map[string]any{"target": map[string]any{"playlistId": "two"}}}}
	if id, saved := AlbumLibraryInfo(ambiguous); id != "" || saved != nil {
		t.Fatal("ambiguous target accepted", id, saved)
	}
}

func TestPlaylistPageCapabilitiesOwnedReadOnlyAndScoped(t *testing.T) {
	// 1. Owned playlist with musicEditablePlaylistDetailHeaderRenderer + deletePlaylistEndpoint.
	var ownedRaw any
	const ownedFixture = `{
		"header": {
			"musicEditablePlaylistDetailHeaderRenderer": {
				"header": {
					"musicResponsiveHeaderRenderer": {
						"buttons": [
							{"buttonRenderer": {"icon": {"iconType": "EDIT"}, "navigationEndpoint": {"playlistEditorEndpoint": {"playlistId": "PL_OWNED"}}}},
							{"menuRenderer": {"items": [
								{"menuServiceItemRenderer": {"text": {"runs": [{"text": "Delete playlist"}]}, "icon": {"iconType": "DELETE"}, "serviceEndpoint": {"confirmDialogEndpoint": {"content": {"confirmDialogRenderer": {"confirmButton": {"buttonRenderer": {"serviceEndpoint": {"deletePlaylistEndpoint": {"playlistId": "PL_OWNED"}}}}}}}}}}
							]}}
						]
					}
				},
				"editHeader": {"musicPlaylistEditHeaderRenderer": {}}
			}
		},
		"contents": {"musicPlaylistShelfRenderer": {"playlistId": "PL_OWNED", "contents": []}}
	}`
	if err := json.Unmarshal([]byte(ownedFixture), &ownedRaw); err != nil {
		t.Fatal(err)
	}
	owned := ParsePage(ownedRaw, "My Playlist", true)
	if owned.Editable == nil || !*owned.Editable || owned.CanReorder == nil || !*owned.CanReorder || owned.CanDelete == nil || !*owned.CanDelete {
		t.Fatalf("owned playlist capabilities wrong: %+v", owned)
	}

	// 2. Read-only curated/public playlist (header menu has only save/share; track rows must not leak).
	var readOnlyRaw any
	const readOnlyFixture = `{
		"header": {
			"musicResponsiveHeaderRenderer": {
				"buttons": [
					{"menuRenderer": {"items": [
						{"toggleMenuServiceItemRenderer": {"defaultServiceEndpoint": {"likeEndpoint": {"status": "LIKE", "target": {"playlistId": "PL_PUBLIC"}}}}},
						{"menuNavigationItemRenderer": {"text": {"runs": [{"text": "Share"}]}, "icon": {"iconType": "SHARE"}}}
					]}}
				]
			}
		},
		"contents": {
			"musicPlaylistShelfRenderer": {
				"playlistId": "PL_PUBLIC",
				"contents": [
					{"musicResponsiveListItemRenderer": {
						"flexColumns": [{"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [{"text": "Track", "navigationEndpoint": {"watchEndpoint": {"videoId": "abcdefghijk"}}}]}}}],
						"menu": {"menuRenderer": {"items": [{"menuServiceItemRenderer": {"icon": {"iconType": "DELETE"}}}]}}
					}}
				]
			}
		}
	}`
	if err := json.Unmarshal([]byte(readOnlyFixture), &readOnlyRaw); err != nil {
		t.Fatal(err)
	}
	ro := ParsePage(readOnlyRaw, "Curated Mix", false)
	if ro.Editable == nil || *ro.Editable || ro.CanReorder == nil || *ro.CanReorder || ro.CanDelete == nil || *ro.CanDelete {
		t.Fatalf("read-only playlist did not return explicit false: %+v", ro)
	}
	encoded, _ := json.Marshal(ro)
	for _, want := range []string{`"editable":false`, `"canReorder":false`, `"canDelete":false`} {
		if !strings.Contains(string(encoded), want) {
			t.Fatalf("read-only playlist JSON missing %s: %s", want, encoded)
		}
	}

	// 3. Collaborative/editable playlist without delete menu item -> editable & reorder true, canDelete false.
	var collabRaw any
	const collabFixture = `{
		"header": {
			"musicDetailHeaderRenderer": {
				"menu": {"menuRenderer": {"items": [
					{"menuNavigationItemRenderer": {"icon": {"iconType": "EDIT"}, "navigationEndpoint": {"playlistEditorEndpoint": {"playlistId": "PL_COLLAB"}}}},
					{"menuNavigationItemRenderer": {"icon": {"iconType": "SHARE"}}}
				]}}
			}
		},
		"contents": {"musicPlaylistShelfRenderer": {"playlistId": "PL_COLLAB", "isEditable": true, "contents": []}}
	}`
	if err := json.Unmarshal([]byte(collabFixture), &collabRaw); err != nil {
		t.Fatal(err)
	}
	collab := ParsePage(collabRaw, "Collab", true)
	if collab.Editable == nil || !*collab.Editable || collab.CanReorder == nil || !*collab.CanReorder || collab.CanDelete == nil || *collab.CanDelete {
		t.Fatalf("collab playlist capabilities wrong: %+v", collab)
	}

	// 4. Unknown playlist (no header, no isEditable) -> nil capabilities (omitted).
	unknown := ParsePage(map[string]any{"musicPlaylistShelfRenderer": map[string]any{"contents": []any{}}}, "Unknown", false)
	if unknown.Editable != nil || unknown.CanReorder != nil || unknown.CanDelete != nil {
		t.Fatalf("unknown playlist should omit capabilities: %+v", unknown)
	}

	// 5. Album header must NOT set playlist capabilities.
	albumPage := ParsePage(map[string]any{
		"header": map[string]any{"musicResponsiveHeaderRenderer": map[string]any{"menu": map[string]any{"menuRenderer": map[string]any{"items": []any{map[string]any{"menuNavigationItemRenderer": map[string]any{"icon": map[string]any{"iconType": "SHARE"}}}}}}}},
	}, "Album", false)
	if albumPage.Editable != nil || albumPage.CanReorder != nil || albumPage.CanDelete != nil {
		t.Fatalf("album page unexpectedly got playlist capabilities: %+v", albumPage)
	}
}
