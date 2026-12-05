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

func TestUpgradeThumbnailURL(t *testing.T) {
	cases := []struct {
		name string
		raw  string
		px   int
		want string
	}{
		{
			name: "lh3 square w60 upgrades to 1200",
			raw:  "https://lh3.googleusercontent.com/abc123=w60-h60-l90-rj",
			px:   1200,
			want: "https://lh3.googleusercontent.com/abc123=w1200-h1200-l90-rj",
		},
		{
			name: "lh3 square s120 snaps to 544",
			raw:  "https://lh3.googleusercontent.com/abc123=s120-c-k-c0x00ffffff-no-rj",
			px:   400,
			want: "https://lh3.googleusercontent.com/abc123=w544-h544-l90-rj",
		},
		{
			name: "lh3 non-square banner preserves aspect ratio",
			raw:  "https://lh3.googleusercontent.com/banner=w400-h200-l90-rj",
			px:   1200,
			want: "https://lh3.googleusercontent.com/banner=w1200-h600-l90-rj",
		},
		{
			name: "ggpht without suffix gets square params",
			raw:  "https://yt3.ggpht.com/avatar123",
			px:   226,
			want: "https://yt3.ggpht.com/avatar123=w226-h226-l90-rj",
		},
		{
			name: "mzstatic upgrades small square",
			raw:  "https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg",
			px:   1200,
			want: "https://is1-ssl.mzstatic.com/image/thumb/a/1200x1200bb.jpg",
		},
		{
			name: "ytimg upgrades mqdefault to hqdefault",
			raw:  "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
			px:   544,
			want: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
		},
		{
			name: "non-https unchanged",
			raw:  "http://lh3.googleusercontent.com/a=w60-h60",
			px:   1200,
			want: "http://lh3.googleusercontent.com/a=w60-h60",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := UpgradeThumbnailURL(tc.raw, tc.px); got != tc.want {
				t.Fatalf("UpgradeThumbnailURL(%q, %d) = %q, want %q", tc.raw, tc.px, got, tc.want)
			}
		})
	}
}
