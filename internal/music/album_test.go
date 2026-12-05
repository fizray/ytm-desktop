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

func TestAlbumPageParsesTwoColumnHeaderAndEnrichesTracks(t *testing.T) {
	const fixture = `{
		"contents": {
			"twoColumnBrowseResultsRenderer": {
				"tabs": [{
					"tabRenderer": {
						"content": {
							"sectionListRenderer": {
								"contents": [{
									"musicResponsiveHeaderRenderer": {
										"title": {"runs": [{"text": "Crush"}]},
										"subtitle": {"runs": [{"text": "Album"}, {"text": " • "}, {"text": "2019"}]},
										"secondSubtitle": {"runs": [{"text": "2 songs"}, {"text": " • "}, {"text": "9 minutes"}]},
										"straplineTextOne": {"runs": [{"text": "Floating Points", "navigationEndpoint": {"browseEndpoint": {"browseId": "UCHLmGIlqt6qD8JlWIlWhs0A", "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_ARTIST"}}}}}]},
										"straplineThumbnail": {"musicThumbnailRenderer": {"thumbnail": {"thumbnails": [{"url": "https://lh3.googleusercontent.com/avatar=w60-h60", "width": 60}, {"url": "https://lh3.googleusercontent.com/avatar=w226-h226", "width": 226}]}}},
										"thumbnail": {"musicThumbnailRenderer": {"thumbnail": {"thumbnails": [{"url": "https://yt3.googleusercontent.com/cover=w544-h544", "width": 544}, {"url": "https://yt3.googleusercontent.com/cover=w120-h120", "width": 120}]}}},
										"description": {"musicDescriptionShelfRenderer": {"description": {"runs": [{"text": "Crush is the second studio album by Sam Shepherd."}]}}},
										"buttons": [
											{"toggleButtonRenderer": {"isToggled": true, "defaultServiceEndpoint": {"likeEndpoint": {"status": "INDIFFERENT", "target": {"playlistId": "OLAK5uy_crush"}}}}},
											{"musicPlayButtonRenderer": {"playNavigationEndpoint": {"watchPlaylistEndpoint": {"playlistId": "OLAK5uy_crush"}}}}
										]
									}
								}]
							}
						}
					}
				}],
				"secondaryContents": {
					"sectionListRenderer": {
						"contents": [
							{
								"musicShelfRenderer": {
									"contents": [
										{
											"musicResponsiveListItemRenderer": {
												"flexColumns": [
													{"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [{"text": "Falaise", "navigationEndpoint": {"watchEndpoint": {"videoId": "xJfpOgQcq9I"}}}]}}},
													{"musicResponsiveListItemFlexColumnRenderer": {"text": {}}},
													{"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [{"text": "553K plays"}]}}}
												],
												"fixedColumns": [{"musicResponsiveListItemFixedColumnRenderer": {"text": {"runs": [{"text": "3:55"}]}}}],
												"menu": {"menuRenderer": {"items": [{"toggleMenuServiceItemRenderer": {"defaultServiceEndpoint": {"likeEndpoint": {"status": "INDIFFERENT", "target": {"videoId": "xJfpOgQcq9I"}}}}}]}}
											}
										},
										{
											"musicResponsiveListItemRenderer": {
												"flexColumns": [
													{"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [{"text": "Last Bloom", "navigationEndpoint": {"watchEndpoint": {"videoId": "yKfpOgQcq9J"}}}]}}},
													{"musicResponsiveListItemFlexColumnRenderer": {"text": {}}},
													{"musicResponsiveListItemFlexColumnRenderer": {"text": {"runs": [{"text": "1.1M plays"}]}}}
												],
												"fixedColumns": [{"musicResponsiveListItemFixedColumnRenderer": {"text": {"runs": [{"text": "5:54"}]}}}],
												"menu": {"menuRenderer": {"items": [{"toggleMenuServiceItemRenderer": {"defaultServiceEndpoint": {"likeEndpoint": {"status": "LIKE", "target": {"videoId": "yKfpOgQcq9J"}}}}}]}}
											}
										}
									]
								}
							},
							{
								"musicCarouselShelfRenderer": {
									"header": {"musicCarouselShelfBasicHeaderRenderer": {"title": {"runs": [{"text": "Other versions"}]}}},
									"contents": [
										{
											"musicTwoRowItemRenderer": {
												"title": {"runs": [{"text": "Crush (Deluxe)"}]},
												"subtitle": {"runs": [{"text": "Album • 2020"}]},
												"thumbnailRenderer": {"musicThumbnailRenderer": {"thumbnail": {"thumbnails": [{"url": "https://yt3.googleusercontent.com/other=w544-h544", "width": 544}]}}},
												"navigationEndpoint": {"browseEndpoint": {"browseId": "MPREb_other", "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_ALBUM"}}}}
											}
										}
									]
								}
							}
						]
					}
				}
			}
		}
	}`
	var raw any
	if err := json.Unmarshal([]byte(fixture), &raw); err != nil {
		t.Fatal(err)
	}
	page := ParsePage(raw, "Pilihan musik", true)
	EnsureAlbumBrowseMetadata(&page, raw, "MPREb_rUHtbYue3u3")

	if page.Title != "Crush" || page.Album == nil {
		t.Fatalf("missing album metadata: %+v", page)
	}
	a := page.Album
	if a.Title != "Crush" || a.Artist != "Floating Points" || a.ArtistBrowseID != "UCHLmGIlqt6qD8JlWIlWhs0A" ||
		a.ArtistAvatar != "https://lh3.googleusercontent.com/avatar=w226-h226" ||
		a.Thumbnail != "https://yt3.googleusercontent.com/cover=w544-h544" ||
		a.Type != "Album" || a.Year != 2019 || a.TrackCount != 2 || a.DurationText != "9 minutes" ||
		a.PlaylistID != "OLAK5uy_crush" || a.BrowseID != "MPREb_rUHtbYue3u3" ||
		a.LibrarySaved == nil || !*a.LibrarySaved ||
		!strings.Contains(a.Description, "Sam Shepherd") {
		t.Fatalf("album header incomplete: %+v", a)
	}
	if len(page.Shelves) != 2 || len(page.Shelves[0].Items) != 2 {
		t.Fatalf("expected 2 shelves with 2 tracks, got %+v", page.Shelves)
	}
	t0 := page.Shelves[0].Items[0]
	if t0.Thumbnail != a.Thumbnail || t0.Artist != "Floating Points" || t0.ArtistBrowseID != a.ArtistBrowseID || t0.Album != "Crush" || t0.AlbumBrowseID != a.BrowseID || t0.Year != 2019 || t0.Plays != "553K plays" || !t0.Liked || t0.Duration != 235 {
		t.Fatalf("track 0 not enriched: %+v", t0)
	}
	t1 := page.Shelves[0].Items[1]
	if t1.Thumbnail != a.Thumbnail || t1.Artist != "Floating Points" || t1.ArtistBrowseID != a.ArtistBrowseID || t1.AlbumBrowseID != a.BrowseID || t1.Plays != "1.1M plays" || t1.Liked {
		t.Fatalf("track 1 not enriched: %+v", t1)
	}
	other := page.Shelves[1].Items[0]
	if other.Thumbnail != "https://yt3.googleusercontent.com/other=w544-h544" {
		t.Fatalf("secondary shelf item thumbnail overwritten: %+v", other)
	}
}
