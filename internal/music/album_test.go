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
