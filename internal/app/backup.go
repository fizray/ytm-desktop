package app

import (
	"errors"
)

func (b *Backend) persistArtworkFeatures(f Features) error {
	return b.Store.WriteBatch(map[string]any{"features.json": f, "artwork-preferences.json": artworkPreferencesFrom(f)})
}

type ArtworkPreferences struct {
	Version          int             `json:"version"`
	Providers        []string        `json:"providers"`
	Disabled         map[string]bool `json:"disabled"`
	DisableOnMetered bool            `json:"disableOnMetered"`
	Metered          bool            `json:"metered"`
	Storefront       string          `json:"storefront"`
	GenreEnabled     bool            `json:"genreEnabled"`
	SignatureBaseURL string          `json:"signatureBaseUrl"`
}

func artworkPreferencesFrom(f Features) ArtworkPreferences {
	return ArtworkPreferences{Version: 1, Providers: append([]string(nil), f.ArtworkProviders...), Disabled: cloneBoolMap(f.ArtworkDisabled), DisableOnMetered: f.ArtworkDisableOnMetered, Metered: f.ArtworkMetered, Storefront: f.AppleMusicStorefront, GenreEnabled: f.GenreEnabled, SignatureBaseURL: f.SignatureBaseURL}
}
func (p ArtworkPreferences) apply(f *Features) {
	f.ArtworkProviders = append([]string(nil), p.Providers...)
	f.ArtworkDisabled = cloneBoolMap(p.Disabled)
	f.ArtworkDisableOnMetered = p.DisableOnMetered
	f.ArtworkMetered = p.Metered
	f.AppleMusicStorefront = p.Storefront
	f.GenreEnabled = p.GenreEnabled
	f.SignatureBaseURL = p.SignatureBaseURL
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
