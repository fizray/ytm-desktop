package model

import "testing"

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
