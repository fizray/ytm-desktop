package app

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"ytmusic-desktop/internal/artwork"
	"ytmusic-desktop/internal/music"
)

// SpotifyCanvas returns the registered Spotify Canvas provider, initializing it
// against the backend secret store if not yet registered.
func (b *Backend) SpotifyCanvas() *artwork.SpotifyCanvas {
	if sp, ok := b.Artwork.Provider("spotify").(*artwork.SpotifyCanvas); ok && sp != nil {
		return sp
	}
	sp := artwork.NewSpotifyCanvas(b.Store)
	b.Artwork.Register(sp)
	return sp
}

func (b *Backend) configureArtwork(f Features) {
	b.Artwork.Configure(artwork.Config{
		Priority: append([]string(nil), f.ArtworkProviders...),
		Disabled: cloneBoolMap(f.ArtworkDisabled),
	})
	b.AppleMusic.SetStorefront(f.AppleMusicStorefront)
}

func (b *Backend) registerArtworkRoutes(mux *http.ServeMux) {
	_ = b.SpotifyCanvas()

	mux.HandleFunc("GET /api/artwork/preferences", func(w http.ResponseWriter, r *http.Request) {
		f := b.featureSnapshot()
		jsonOut(w, map[string]any{
			"providers":    f.ArtworkProviders,
			"disabled":     f.ArtworkDisabled,
			"appleMusic":   map[string]any{"storefront": f.AppleMusicStorefront},
			"spotify":      b.SpotifyCanvas().Status(),
			"genreEnabled": f.GenreEnabled,
		})
	})

	mux.HandleFunc("PUT /api/artwork/preferences", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Providers    []string        `json:"providers"`
			Disabled     map[string]bool `json:"disabled"`
			Storefront   string          `json:"storefront"`
			GenreEnabled bool            `json:"genreEnabled"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("artwork preferences invalid"))
			return
		}
		if v.Storefront == "" {
			v.Storefront = "us"
		}
		b.mu.Lock()
		next := b.Features
		next.ArtworkProviders = v.Providers
		next.ArtworkDisabled = v.Disabled
		next.AppleMusicStorefront = strings.ToLower(strings.TrimSpace(v.Storefront))
		next.GenreEnabled = v.GenreEnabled
		err := next.Validate()
		if err == nil {
			err = b.persistArtworkFeatures(next)
		}
		if err == nil {
			b.Features = next
		}
		b.mu.Unlock()
		if err != nil {
			failure(w, 400, err)
			return
		}
		b.configureArtwork(next)
		jsonOut(w, map[string]any{
			"providers":    next.ArtworkProviders,
			"disabled":     next.ArtworkDisabled,
			"appleMusic":   map[string]any{"storefront": next.AppleMusicStorefront},
			"spotify":      b.SpotifyCanvas().Status(),
			"genreEnabled": next.GenreEnabled,
		})
	})

	mux.HandleFunc("GET /api/artwork/spotify", func(w http.ResponseWriter, r *http.Request) {
		jsonOut(w, b.SpotifyCanvas().Status())
	})

	mux.HandleFunc("PUT /api/artwork/spotify", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			SpDC        string `json:"spDc"`
			Cookie      string `json:"cookie"`
			AccessToken string `json:"accessToken"`
			Token       string `json:"token"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("Spotify Canvas configuration invalid"))
			return
		}
		accessToken := v.AccessToken
		if accessToken == "" {
			accessToken = v.Token
		}
		sp := b.SpotifyCanvas()
		if err := sp.ConfigureSession(v.SpDC, v.Cookie, accessToken); err != nil {
			failure(w, 400, err)
			return
		}
		verifyCtx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		verifyErr := sp.VerifySession(verifyCtx)
		cancel()
		if verifyErr != nil {
			_ = sp.Disconnect()
			failure(w, 400, verifyErr)
			return
		}
		// Auto-enable Spotify in artwork provider preferences once connected.
		b.mu.Lock()
		next := b.Features
		if next.ArtworkDisabled == nil {
			next.ArtworkDisabled = map[string]bool{}
		} else {
			next.ArtworkDisabled = cloneBoolMap(next.ArtworkDisabled)
		}
		if next.ArtworkDisabled["spotify"] {
			delete(next.ArtworkDisabled, "spotify")
			if err := b.persistArtworkFeatures(next); err == nil {
				b.Features = next
			}
		}
		b.mu.Unlock()
		b.configureArtwork(b.featureSnapshot())
		b.Artwork.ClearCache()
		jsonOut(w, sp.Status())
	})

	mux.HandleFunc("DELETE /api/artwork/spotify", func(w http.ResponseWriter, r *http.Request) {
		sp := b.SpotifyCanvas()
		if err := sp.Disconnect(); err != nil {
			failure(w, 500, err)
			return
		}
		b.Artwork.ClearCache()
		jsonOut(w, sp.Status())
	})

	mux.HandleFunc("GET /api/artwork", func(w http.ResponseWriter, r *http.Request) {
		duration, _ := strconv.Atoi(r.URL.Query().Get("duration"))
		q := artwork.Query{
			ID:              r.URL.Query().Get("id"),
			Title:           r.URL.Query().Get("title"),
			Artist:          r.URL.Query().Get("artist"),
			Album:           r.URL.Query().Get("album"),
			Thumbnail:       r.URL.Query().Get("thumbnail"),
			DurationSeconds: duration,
			ArtistOnly:      r.URL.Query().Get("kind") == "artist",
		}
		if len(q.Title) > 500 || len(q.Artist) > 500 || len(q.Album) > 500 || duration < 0 || duration > 86400 {
			failure(w, 400, errors.New("artwork lookup metadata invalid"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
		defer cancel()
		result, statuses := b.Artwork.Lookup(ctx, q)
		jsonOut(w, map[string]any{
			"result":            result,
			"statuses":          statuses,
			"fallbackThumbnail": music.UpgradeThumbnailURL(q.Thumbnail, 1200),
		})
	})

	mux.HandleFunc("GET /api/genre", func(w http.ResponseWriter, r *http.Request) {
		artist := strings.TrimSpace(r.URL.Query().Get("artist"))
		if len(artist) > 500 {
			failure(w, 400, errors.New("artist name too long"))
			return
		}
		f := b.featureSnapshot()
		if !f.GenreEnabled {
			jsonOut(w, artwork.GenreResult{Artist: artist, Provider: "musicbrainz", Status: "disabled"})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		defer cancel()
		v, e := b.Genres.Lookup(ctx, artist)
		if e != nil {
			jsonOut(w, artwork.GenreResult{Artist: artist, Provider: "musicbrainz", Status: "failed", Error: e.Error()})
			return
		}
		jsonOut(w, v)
	})
}
