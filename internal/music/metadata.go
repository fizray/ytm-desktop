package music

import (
	"context"
	"regexp"
	"strconv"
	"strings"
	"ytmusic-desktop/internal/model"
)

type ItemMetadata struct {
	ReleaseDate                        string
	Year                               int
	ViewCount, LikeCount, CommentCount int64
	MusicVideoType                     string
}

var yearPattern = regexp.MustCompile(`\b(?:19|20)\d{2}\b`)
var numberPattern = regexp.MustCompile(`(?i)^\s*([\d,.]+)\s*([KMB])?`)

func numberValue(v any) int64 {
	if n, ok := v.(float64); ok && n >= 0 && n < 9e18 {
		return int64(n)
	}
	if n, ok := v.(int64); ok && n >= 0 {
		return n
	}
	m := numberPattern.FindStringSubmatch(strings.TrimSpace(str(v)))
	if len(m) == 0 {
		return 0
	}
	base, e := strconv.ParseFloat(strings.ReplaceAll(m[1], ",", ""), 64)
	if e != nil {
		return 0
	}
	if m[2] != "" {
		switch strings.ToUpper(m[2]) {
		case "K":
			base *= 1e3
		case "M":
			base *= 1e6
		case "B":
			base *= 1e9
		}
	}
	if base < 0 || base > 9e18 {
		return 0
	}
	return int64(base)
}
func metadataFromRenderer(v any) ItemMetadata {
	var out ItemMetadata
	walk(v, func(m map[string]any) bool {
		if out.MusicVideoType == "" {
			out.MusicVideoType = str(m["musicVideoType"])
		}
		if out.ReleaseDate == "" {
			for _, k := range []string{"releaseDate", "releaseDateText", "yearText"} {
				if x := text(m[k]); x != "" {
					if y := yearPattern.FindString(x); y != "" {
						out.ReleaseDate = x
						out.Year, _ = strconv.Atoi(y)
						break
					}
				}
			}
		}
		if out.Year == 0 {
			if x := yearPattern.FindString(text(m["year"])); x != "" {
				out.Year, _ = strconv.Atoi(x)
			}
		}
		for _, field := range []struct {
			key string
			dst *int64
		}{{"viewCount", &out.ViewCount}, {"likeCount", &out.LikeCount}, {"commentCount", &out.CommentCount}} {
			if *field.dst == 0 {
				*field.dst = numberValue(m[field.key])
				if *field.dst == 0 {
					*field.dst = numberValue(str(m[field.key]))
				}
			}
			label := strings.ToLower(text(m[field.key+"Text"]))
			if *field.dst == 0 && label != "" {
				*field.dst = numberValue(label)
			}
		}
		return false
	})
	return out
}
func IsMusicVideo(kind string) bool {
	k := strings.ToUpper(kind)
	return strings.Contains(k, "MUSIC_VIDEO_TYPE_OMV") || strings.Contains(k, "MUSIC_VIDEO_TYPE_UGC")
}
func FindAudioCounterpart(original model.Item, candidates []model.Item) (model.Item, bool) {
	title := canonical(original.Title)
	artist := canonical(original.Artist)
	if title == "" || artist == "" {
		return model.Item{}, false
	}
	for _, candidate := range candidates {
		if candidate.Kind != "song" || candidate.ID == original.ID || IsMusicVideo(candidate.MusicVideoType) || canonical(candidate.Title) != title || canonical(candidate.Artist) != artist {
			continue
		}
		if original.Album != "" && candidate.Album != "" && canonical(original.Album) != canonical(candidate.Album) {
			continue
		}
		if original.Duration > 0 && candidate.Duration > 0 {
			diff := original.Duration - candidate.Duration
			if diff < 0 {
				diff = -diff
			}
			if diff > max(3, original.Duration/40) {
				continue
			}
		}
		candidate.AudioCounterpartID = candidate.ID
		return candidate, true
	}
	return model.Item{}, false
}
func canonical(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	var b strings.Builder
	for _, r := range s {
		if r >= 'a' && r <= 'z' || r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}
func SearchAudioCounterpart(ctx context.Context, original model.Item, search func(context.Context, string) ([]model.Item, error)) (model.Item, bool, error) {
	if !IsMusicVideo(original.MusicVideoType) {
		return original, false, nil
	}
	items, err := search(ctx, original.Title+" "+original.Artist)
	if err != nil {
		return original, false, err
	}
	candidate, ok := FindAudioCounterpart(original, items)
	if !ok {
		return original, false, nil
	}
	return candidate, true, nil
}
