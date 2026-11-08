package app

import (
	"context"
	"encoding/json"
	"testing"
	"ytmusic-desktop/internal/lyrics"
)

type fakeLyricsYTM struct{ calls []string }

func (f *fakeLyricsYTM) Request(_ context.Context, endpoint string, payload map[string]any) (map[string]any, error) {
	f.calls = append(f.calls, endpoint)
	if endpoint == "next" {
		return map[string]any{"tabs": []any{map[string]any{"tabRenderer": map[string]any{"title": map[string]any{"simpleText": "Lyrics"}, "endpoint": map[string]any{"browseEndpoint": map[string]any{"browseId": "FEmusic_lyrics"}}}}}}, nil
	}
	return map[string]any{"musicDescriptionShelfRenderer": map[string]any{"description": map[string]any{"runs": []any{map[string]any{"text": "line one"}}}}}, nil
}

func TestPreferencesPreserveAddedFieldsWhenOlderClientOmitsThem(t *testing.T) {
	previous := DefaultFeatures()
	previous.LyricsPreferWords = true
	previous.ListenBrainzEnabled = true
	v := DefaultFeatures()
	raw := map[string]json.RawMessage{"lyricsPreferWords": json.RawMessage("false")}
	preserveOmittedFeatures(&v, previous, raw)
	if !v.ListenBrainzEnabled || v.LyricsPreferWords {
		t.Fatal("omitted fields should persist and explicit false should apply")
	}
	if err := v.Validate(); err != nil {
		t.Fatal(err)
	}
}
func TestYTMUsesLyricsTabBrowseEndpoint(t *testing.T) {
	c := &fakeLyricsYTM{}
	got, e := ytmLyricsFetch(context.Background(), c, lyrics.Track{ID: "abc12345678"})
	if e != nil || got != "line one" || len(c.calls) != 2 || c.calls[0] != "next" || c.calls[1] != "browse" {
		t.Fatalf("unexpected lyrics flow: %q %v calls=%v", got, e, c.calls)
	}
	id := lyricsBrowseID(map[string]any{"title": map[string]any{"simpleText": "Home"}})
	if id != "" {
		t.Fatalf("selected unrelated tab: %q", id)
	}
}
