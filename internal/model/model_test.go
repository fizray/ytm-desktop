package model

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestLegacyArtistRepairKeepsNamesAndQueueIdentity(t *testing.T) {
	for _, artist := range []string{"Don Toliver", "Song", "Song of Hope", "Earth, Wind & Fire", "AC/DC"} {
		if got := NormalizeItem(Item{Kind: "song", Artist: artist}).Artist; got != artist {
			t.Errorf("changed %q to %q", artist, got)
		}
	}
	i := Item{ID: "abcdefghijk", Title: "5X", Artist: "Song · Don Toliver", Kind: "song", Liked: true}
	got := NormalizeItem(i)
	if got.Artist != "Don Toliver" || got.ID != i.ID || got.Title != i.Title || !got.Liked {
		t.Fatal(got)
	}
}

func TestPlaylistCapabilityTriStateJSONEncoding(t *testing.T) {
	f := false
	tr := true

	unknownPage, err := json.Marshal(Page{Title: "Unknown"})
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{`"editable"`, `"canReorder"`, `"canDelete"`} {
		if strings.Contains(string(unknownPage), key) {
			t.Fatalf("nil capability was not omitted from Page JSON: %s", unknownPage)
		}
	}

	readOnlyPage, err := json.Marshal(Page{Title: "ReadOnly", Editable: &f, CanReorder: &f, CanDelete: &f})
	if err != nil {
		t.Fatal(err)
	}
	for _, expected := range []string{`"editable":false`, `"canReorder":false`, `"canDelete":false`} {
		if !strings.Contains(string(readOnlyPage), expected) {
			t.Fatalf("explicit false missing from Page JSON: %s", readOnlyPage)
		}
	}

	ownedItem, err := json.Marshal(Item{ID: "VLPL1", Kind: "playlist", Editable: &tr, CanReorder: &tr, CanDelete: &tr})
	if err != nil {
		t.Fatal(err)
	}
	for _, expected := range []string{`"editable":true`, `"canReorder":true`, `"canDelete":true`} {
		if !strings.Contains(string(ownedItem), expected) {
			t.Fatalf("explicit true missing from Item JSON: %s", ownedItem)
		}
	}
}
