package music

import (
	"encoding/json"
	"strings"
	"testing"
	"ytmusic-desktop/internal/model"
)

func TestAvailableMetadataPreservesDateAndKnownZeroCounts(t *testing.T) {
	raw := map[string]any{"releaseDate": "2024-03-15", "yearText": map[string]any{"simpleText": "2024"}, "viewCount": "0", "likeCount": float64(0), "commentCountText": map[string]any{"simpleText": "0 comments"}}
	item := parseItem(raw, false)
	encoded, _ := json.Marshal(item)
	for _, field := range []string{`"releaseDate":"2024-03-15"`, `"year":2024`, `"viewCount":0`, `"likeCount":0`, `"commentCount":0`} {
		if !strings.Contains(string(encoded), field) {
			t.Fatalf("lost available metadata %s: %s", field, encoded)
		}
	}
	missing, _ := json.Marshal(parseItem(map[string]any{"viewCount": "unavailable", "likeCount": float64(-1)}, false))
	for _, field := range []string{"viewCount", "likeCount", "commentCount"} {
		if strings.Contains(string(missing), field) {
			t.Fatalf("invented unavailable count: %s", missing)
		}
	}
}

func TestReleaseMetadataPrefersExplicitDateOverNestedYear(t *testing.T) {
	for _, tc := range []struct {
		raw  map[string]any
		date string
		year int
	}{
		{map[string]any{"year": float64(2021)}, "2021", 2021},
		{map[string]any{"releaseDateText": map[string]any{"runs": []any{map[string]any{"text": "March 15, 2024"}}}}, "March 15, 2024", 2024},
		{map[string]any{"yearText": map[string]any{"simpleText": "2020"}, "detail": map[string]any{"releaseDate": "2024-03-15"}}, "2024-03-15", 2024},
	} {
		got := metadataFromRenderer(tc.raw)
		if got.ReleaseDate != tc.date || got.Year != tc.year {
			t.Fatalf("lost date precedence: %+v", got)
		}
	}
}

func TestAudioCounterpartRetainsNonLatinIdentity(t *testing.T) {
	original := model.Item{ID: "original123", Title: "夜に駆ける", Artist: "ヨアソビ", Album: "第一", Kind: "song", Duration: 240}
	wrong := original
	wrong.ID, wrong.Title = "wrong_____1", "群青"
	if _, ok := FindAudioCounterpart(original, []model.Item{wrong}); ok {
		t.Fatal("different Japanese titles matched")
	}
	correct := original
	correct.ID, correct.MusicVideoType = "correct___1", "MUSIC_VIDEO_TYPE_ATV"
	if got, ok := FindAudioCounterpart(original, []model.Item{correct}); !ok || got.ID != correct.ID {
		t.Fatal("identical Japanese recording was not matched")
	}
	wrong = correct
	wrong.Album = "第二"
	if _, ok := FindAudioCounterpart(original, []model.Item{wrong}); ok {
		t.Fatal("different Japanese albums matched")
	}
}
