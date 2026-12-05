package app

import (
	"errors"
)

func (b *Backend) persistArtworkFeatures(f Features) error {
	return b.Store.WriteBatch(map[string]any{"features.json": f, "artwork-preferences.json": artworkPreferencesFrom(f)})
}

type ArtworkPreferences struct {
	Version      int             `json:"version"`
	Providers    []string        `json:"providers"`
	Disabled     map[string]bool `json:"disabled"`
	Storefront   string          `json:"storefront"`
	GenreEnabled bool            `json:"genreEnabled"`
}

func artworkPreferencesFrom(f Features) ArtworkPreferences {
	return ArtworkPreferences{
		Version:      1,
		Providers:    append([]string(nil), f.ArtworkProviders...),
		Disabled:     cloneBoolMap(f.ArtworkDisabled),
		Storefront:   f.AppleMusicStorefront,
		GenreEnabled: f.GenreEnabled,
	}
}

func (p ArtworkPreferences) apply(f *Features) {
	f.ArtworkProviders = append([]string(nil), p.Providers...)
	f.ArtworkDisabled = cloneBoolMap(p.Disabled)
	f.AppleMusicStorefront = p.Storefront
	f.GenreEnabled = p.GenreEnabled
	sanitizeArtworkFeatures(f)
}

func (p ArtworkPreferences) Validate() error {
	if p.Version != 1 {
		return errors.New("invalid artwork preferences")
	}
	f := DefaultFeatures()
	p.apply(&f)
	return f.Validate()
}

func cloneBoolMap(source map[string]bool) map[string]bool {
	out := make(map[string]bool, len(source))
	for k, v := range source {
		out[k] = v
	}
	return out
}
