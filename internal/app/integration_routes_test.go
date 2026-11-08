package app

import (
	"testing"
	"ytmusic-desktop/internal/model"
)

func TestPrimaryArtistOnlyRemovesExplicitFeatures(t *testing.T) {
	for _, name := range []string{"AC/DC", "Earth, Wind & Fire"} {
		if got := primaryArtist(model.Item{Artist: name}, true).Artist; got != name {
			t.Fatalf("artist name corrupted: %q -> %q", name, got)
		}
	}
	if got := primaryArtist(model.Item{Artist: "Main Artist feat. Guest"}, true).Artist; got != "Main Artist" {
		t.Fatalf("featured artist marker not stripped: %q", got)
	}
}
