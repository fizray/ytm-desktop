package app

import (
	"errors"
	"strconv"
	"strings"
)

type Features struct {
	Version                    int             `json:"version"`
	HiddenShelves              []string        `json:"hiddenShelves"`
	HideVideos                 bool            `json:"hideVideos"`
	MusicOnly                  bool            `json:"musicOnly"`
	Theme                      string          `json:"theme"`
	CoverTint                  *bool           `json:"coverTint,omitempty"`
	Font                       string          `json:"font"`
	ReduceMotion               bool            `json:"reduceMotion"`
	PlayerMode                 string          `json:"playerMode"`
	Language                   string          `json:"language"`
	CrossfadeSeconds           int             `json:"crossfadeSeconds"`
	AudioCacheBytes            int64           `json:"audioCacheBytes"`
	ImageCacheBytes            int64           `json:"imageCacheBytes"`
	ScrobbleMinTrackSeconds    int             `json:"scrobbleMinTrackSeconds"`
	ScrobbleMinListenedSeconds int             `json:"scrobbleMinListenedSeconds"`
	ScrobbleMinPercent         int             `json:"scrobbleMinPercent"`
	ScrobblePrimaryArtist      bool            `json:"scrobblePrimaryArtist"`
	ListenBrainzEnabled        bool            `json:"listenBrainzEnabled"`
	DiscordEnabled             bool            `json:"discordEnabled"`
	DiscordClientID            string          `json:"discordClientId"`
	DiscordActivity            string          `json:"discordActivity"`
	DiscordShowButtons         bool            `json:"discordShowButtons"`
	LyricsProviders            []string        `json:"lyricsProviders"`
	LyricsDisabled             map[string]bool `json:"lyricsDisabled"`
	LyricsPreferWords          bool            `json:"lyricsPreferWords"`
	LyricsBlurInactive         bool            `json:"lyricsBlurInactive"`
	LyricsRomanizeEnabled      bool            `json:"lyricsRomanizeEnabled"`
	LyricsTranslationEnabled   bool            `json:"lyricsTranslationEnabled"`
	LyricsOffsetSeconds        int             `json:"lyricsOffsetSeconds"`
	LyricsTranslationURL       string          `json:"lyricsTranslationUrl"`
	LyricsTranslationTarget    string          `json:"lyricsTranslationTarget"`
	LyricsRomanizationURL      string          `json:"lyricsRomanizationUrl"`
	LyricsRomanizationLanguage string          `json:"lyricsRomanizationLanguage"`
	ArtworkProviders           []string        `json:"artworkProviders"`
	ArtworkDisabled            map[string]bool `json:"artworkDisabled"`
	AppleMusicStorefront       string          `json:"appleMusicStorefront"`
	GenreEnabled               bool            `json:"genreEnabled"`
}

func boolPtr(v bool) *bool { return &v }

func normalizeFeatures(f *Features) {
	if f.CoverTint == nil {
		f.CoverTint = boolPtr(true)
	}
	sanitizeArtworkFeatures(f)
}

// sanitizeArtworkFeatures upgrades legacy persisted artwork provider lists
// (which may contain removed "itunes" or "community" entries) without failing
// startup or backup restore.
func sanitizeArtworkFeatures(f *Features) {
	cleaned := make([]string, 0, len(f.ArtworkProviders))
	seen := map[string]bool{}
	for _, id := range f.ArtworkProviders {
		if id == "itunes" || id == "community" || id == "signature" {
			continue
		}
		if id == "apple-music" {
			id = "apple"
		}
		if !validArtworkProviderID(id) || seen[id] {
			continue
		}
		seen[id] = true
		cleaned = append(cleaned, id)
	}
	if len(cleaned) == 0 {
		cleaned = []string{"apple", "tidal", "spotify"}
	}
	f.ArtworkProviders = cleaned
	if f.ArtworkDisabled == nil {
		f.ArtworkDisabled = map[string]bool{}
	} else {
		nextDisabled := make(map[string]bool, len(f.ArtworkDisabled))
		for id, disabled := range f.ArtworkDisabled {
			if id == "itunes" || id == "community" || id == "signature" {
				continue
			}
			if id == "apple-music" {
				id = "apple"
			}
			if validArtworkProviderID(id) && disabled {
				nextDisabled[id] = true
			}
		}
		f.ArtworkDisabled = nextDisabled
	}
	if strings.TrimSpace(f.AppleMusicStorefront) == "" {
		f.AppleMusicStorefront = "us"
	} else {
		f.AppleMusicStorefront = strings.ToLower(strings.TrimSpace(f.AppleMusicStorefront))
	}
}

func DefaultFeatures() Features {
	return Features{
		Version:                 1,
		HiddenShelves:           []string{},
		Theme:                   "system",
		CoverTint:               boolPtr(true),
		Font:                    "system",
		PlayerMode:              "full",
		Language:                "id",
		AudioCacheBytes:         512 << 20,
		ImageCacheBytes:         128 << 20,
		ScrobbleMinTrackSeconds: 30,
		DiscordActivity:         "track",
		LyricsBlurInactive:      true,
		LyricsProviders:         []string{"lrclib", "youtube-music"},
		LyricsDisabled:          map[string]bool{},
		ArtworkProviders:        []string{"apple", "tidal", "spotify"},
		ArtworkDisabled:         map[string]bool{"spotify": true},
		AppleMusicStorefront:    "us",
	}
}

func (f Features) Validate() error {
	if f.Version != 1 || len(f.HiddenShelves) > 100 || f.Theme != "system" && f.Theme != "light" && f.Theme != "dark" && f.Theme != "oled" || f.Font != "system" && f.Font != "sans" && f.Font != "serif" || f.PlayerMode != "full" && f.PlayerMode != "compact" || len(f.Language) > 16 || f.CrossfadeSeconds < 0 || f.CrossfadeSeconds > 12 || f.AudioCacheBytes < 1<<20 || f.AudioCacheBytes > 20<<30 || f.ImageCacheBytes < 1<<20 || f.ImageCacheBytes > 4<<30 || f.ScrobbleMinTrackSeconds < 0 || f.ScrobbleMinTrackSeconds > 3600 || f.ScrobbleMinListenedSeconds < 0 || f.ScrobbleMinListenedSeconds > 3600 || f.ScrobbleMinPercent < 0 || f.ScrobbleMinPercent > 100 || len(f.DiscordClientID) > 32 || f.DiscordActivity != "track" && f.DiscordActivity != "artist" && f.DiscordActivity != "app" {
		return errors.New("invalid preferences")
	}
	if f.DiscordEnabled && (len(f.DiscordClientID) < 17 || len(f.DiscordClientID) > 20 || strings.Trim(f.DiscordClientID, "0123456789") != "") {
		return errors.New("invalid Discord application ID")
	}
	if f.DiscordClientID != "" {
		if _, err := strconv.ParseUint(f.DiscordClientID, 10, 64); err != nil {
			return errors.New("invalid Discord application ID")
		}
	}
	if len(f.LyricsProviders) > 8 || len(f.LyricsDisabled) > 8 || f.LyricsOffsetSeconds < -30 || f.LyricsOffsetSeconds > 30 || len(f.LyricsTranslationURL) > 500 || len(f.LyricsTranslationTarget) > 16 || len(f.LyricsRomanizationURL) > 500 || len(f.LyricsRomanizationLanguage) > 32 {
		return errors.New("invalid lyrics preferences")
	}
	if (f.LyricsTranslationURL != "" && safeTranslationURL(f.LyricsTranslationURL) != nil) || (f.LyricsRomanizationURL != "" && safeTranslationURL(f.LyricsRomanizationURL) != nil) {
		return errors.New("invalid lyrics service URL")
	}
	seen := map[string]bool{}
	for _, id := range f.LyricsProviders {
		if id != "lrclib" && id != "youtube-music" {
			return errors.New("invalid lyrics provider")
		}
		if seen[id] {
			return errors.New("duplicate lyrics provider")
		}
		seen[id] = true
	}
	for id := range f.LyricsDisabled {
		if id != "lrclib" && id != "youtube-music" {
			return errors.New("invalid disabled lyrics provider")
		}
	}
	if len(f.ArtworkProviders) > 8 || len(f.ArtworkDisabled) > 8 || len(f.AppleMusicStorefront) > 3 {
		return errors.New("invalid artwork preferences")
	}
	aSeen := map[string]bool{}
	for _, id := range f.ArtworkProviders {
		if !validArtworkProviderID(id) {
			return errors.New("invalid artwork provider")
		}
		if aSeen[id] {
			return errors.New("duplicate artwork provider")
		}
		aSeen[id] = true
	}
	for id := range f.ArtworkDisabled {
		if !aSeen[id] && !validArtworkProviderID(id) {
			return errors.New("invalid disabled artwork provider")
		}
	}
	for _, s := range f.HiddenShelves {
		if len(s) == 0 || len(s) > 120 {
			return errors.New("invalid shelf id")
		}
	}
	return nil
}

func validArtworkProviderID(id string) bool {
	switch id {
	case "apple", "apple-music", "tidal", "spotify":
		return true
	default:
		return false
	}
}
