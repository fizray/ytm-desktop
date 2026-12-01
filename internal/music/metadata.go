package music

import (
	"context"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"ytmusic-desktop/internal/model"
)

type ItemMetadata struct {
	ReleaseDate                        string
	Year                               int
	ViewCount, LikeCount, CommentCount *int64
	MusicVideoType                     string
}

var yearPattern = regexp.MustCompile(`\b(?:19|20)\d{2}\b`)
var numberPattern = regexp.MustCompile(`(?i)^\s*([\d,.]+)\s*([KMB])?`)

func numberValue(v any) *int64 {
	if n, ok := v.(float64); ok && n >= 0 && n < 9e18 {
		value := int64(n)
		return &value
	}
	if n, ok := v.(int64); ok && n >= 0 {
		return &n
	}
	if n, ok := v.(int); ok && n >= 0 {
		value := int64(n)
		return &value
	}
	label := str(v)
	if label == "" {
		label = text(v)
	}
	m := numberPattern.FindStringSubmatch(strings.TrimSpace(label))
	if len(m) == 0 {
		return nil
	}
	base, e := strconv.ParseFloat(strings.ReplaceAll(m[1], ",", ""), 64)
	if e != nil {
		return nil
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
		return nil
	}
	value := int64(base)
	return &value
}
func metadataFromRenderer(v any) ItemMetadata {
	var out ItemMetadata
	dateRank := 0
	walk(v, func(m map[string]any) bool {
		if out.MusicVideoType == "" {
			out.MusicVideoType = str(m["musicVideoType"])
		}
		{
			for i, k := range []string{"releaseDate", "releaseDateText", "yearText", "year"} {
				rank := 4 - i
				x := str(m[k])
				if x == "" {
					x = text(m[k])
				}
				if k == "year" && x == "" {
					if n := numberValue(m[k]); n != nil {
						x = strconv.FormatInt(*n, 10)
					}
				}
				if x != "" && rank > dateRank {
					if y := yearPattern.FindString(x); y != "" {
						out.ReleaseDate = x
						out.Year, _ = strconv.Atoi(y)
						dateRank = rank
						break
					}
				}
			}
		}
		for _, field := range []struct {
			key string
			dst **int64
		}{{"viewCount", &out.ViewCount}, {"likeCount", &out.LikeCount}, {"commentCount", &out.CommentCount}} {
			if *field.dst == nil {
				*field.dst = numberValue(m[field.key])
			}
			if *field.dst == nil {
				*field.dst = numberValue(m[field.key+"Text"])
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
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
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
