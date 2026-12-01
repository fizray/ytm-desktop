package app

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"ytmusic-desktop/internal/artwork"
	"ytmusic-desktop/internal/netmeter"
)

var detectAutoMetered = func() bool {
	metered, err := netmeter.IsMetered()
	if err != nil {
		return false
	}
	return metered
}

// AutoMetered reports whether the OS currently indicates a metered connection.
func (b *Backend) AutoMetered() bool {
	return detectAutoMetered()
}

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

func safeSignatureURL(raw string) error {
	u, e := url.Parse(raw)
	if e != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return errors.New("signature API must use HTTPS")
	}
	return nil
}

func (b *Backend) configureArtwork(f Features) {
	b.Artwork.Configure(artwork.Config{
		Priority:         append([]string(nil), f.ArtworkProviders...),
		Disabled:         f.ArtworkDisabled,
		Metered:          f.ArtworkMetered,
		MeteredMode:      f.ArtworkMeteredMode,
		DisableOnMetered: f.ArtworkDisableOnMetered,
		AutoMetered:      b.AutoMetered,
	})
	b.AppleMusic.SetStorefront(f.AppleMusicStorefront)
}

func (b *Backend) registerArtworkRoutes(mux *http.ServeMux) {
	_ = b.SpotifyCanvas()
	b.Artwork.SetAutoMetered(b.AutoMetered, b.featureSnapshot().ArtworkMeteredMode)

	mux.HandleFunc("GET /api/artwork/signature/image", func(w http.ResponseWriter, r *http.Request) {
		f := b.featureSnapshot()
		if f.SignatureBaseURL == "" {
			failure(w, 503, errors.New("signature service is not configured"))
			return
		}
		base, err := url.Parse(f.SignatureBaseURL)
		if err != nil || safeSignatureURL(f.SignatureBaseURL) != nil {
			failure(w, 400, errors.New("signature service URL invalid"))
			return
		}
		allowed := func(u *url.URL) bool {
			return u.Scheme == "https" && u.User == nil && strings.EqualFold(u.Host, base.Host)
		}
		client := &http.Client{Timeout: 8 * time.Second}
		if b.Signature.HTTP != nil {
			*client = *b.Signature.HTTP
			client.Timeout = 8 * time.Second
		}
		client.CheckRedirect = func(req *http.Request, via []*http.Request) error {
			if len(via) >= 3 || !allowed(req.URL) {
				return errors.New("signature image redirect denied")
			}
			return nil
		}
		ctx, cancel := context.WithTimeout(r.Context(), 9*time.Second)
		defer cancel()
		meteredBlocked := f.IsMetered(b.AutoMetered()) && f.ArtworkDisableOnMetered
		data, mime, err := cacheImageWithPolicy(ctx, b.ImageCache, client, r.URL.Query().Get("url"), allowed, !meteredBlocked)
		if err != nil {
			if errors.Is(err, errImageNetworkDisabled) {
				failure(w, 403, err)
				return
			}
			failure(w, 400, err)
			return
		}
		w.Header().Set("Content-Type", mime)
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(data)
	})
	mux.HandleFunc("GET /api/artwork/preferences", func(w http.ResponseWriter, r *http.Request) {
		f := b.featureSnapshot()
		autoMetered := b.AutoMetered()
		effectiveMetered := f.IsMetered(autoMetered)
		jsonOut(w, map[string]any{
			"providers":        f.ArtworkProviders,
			"disabled":         f.ArtworkDisabled,
			"disableOnMetered": f.ArtworkDisableOnMetered,
			"metered":          f.ArtworkMetered,
			"meteredMode":      f.EffectiveMeteredMode(),
			"autoMetered":      autoMetered,
			"effectiveMetered": effectiveMetered,
			"appleMusic":       map[string]any{"configured": b.AppleMusic.Configured(), "storefront": f.AppleMusicStorefront},
			"spotify":          b.SpotifyCanvas().Status(),
			"signature":        map[string]any{"configured": f.SignatureBaseURL != "", "baseUrl": f.SignatureBaseURL},
			"genreEnabled":     f.GenreEnabled,
		})
	})
	mux.HandleFunc("PUT /api/artwork/preferences", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Providers        []string        `json:"providers"`
			Disabled         map[string]bool `json:"disabled"`
			DisableOnMetered bool            `json:"disableOnMetered"`
			Metered          bool            `json:"metered"`
			MeteredMode      string          `json:"meteredMode"`
			Storefront       string          `json:"storefront"`
			GenreEnabled     bool            `json:"genreEnabled"`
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
		next.ArtworkDisableOnMetered = v.DisableOnMetered
		if v.MeteredMode != "" {
			next.ArtworkMeteredMode = v.MeteredMode
			next.ArtworkMetered = v.MeteredMode == "metered"
		} else {
			next.ArtworkMetered = v.Metered
			if v.Metered {
				next.ArtworkMeteredMode = "metered"
			} else {
				next.ArtworkMeteredMode = "unmetered"
			}
		}
		next.AppleMusicStorefront = v.Storefront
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
		autoMetered := b.AutoMetered()
		jsonOut(w, map[string]any{
			"providers":        next.ArtworkProviders,
			"disabled":         next.ArtworkDisabled,
			"disableOnMetered": next.ArtworkDisableOnMetered,
			"metered":          next.ArtworkMetered,
			"meteredMode":      next.EffectiveMeteredMode(),
			"autoMetered":      autoMetered,
			"effectiveMetered": next.IsMetered(autoMetered),
			"genreEnabled":     next.GenreEnabled,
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
	mux.HandleFunc("PUT /api/artwork/apple-music", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			DeveloperToken string `json:"developerToken"`
			Storefront     string `json:"storefront"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("Apple Music configuration invalid"))
			return
		}
		if v.Storefront == "" {
			v.Storefront = b.featureSnapshot().AppleMusicStorefront
		}
		if len(v.Storefront) != 2 {
			failure(w, 400, errors.New("storefront must be a two-letter code"))
			return
		}
		if e := b.AppleMusic.ConfigureToken(v.DeveloperToken); e != nil {
			failure(w, 400, e)
			return
		}
		b.mu.Lock()
		next := b.Features
		next.AppleMusicStorefront = strings.ToLower(v.Storefront)
		e := next.Validate()
		if e == nil {
			e = b.persistArtworkFeatures(next)
		}
		if e == nil {
			b.Features = next
		}
		b.mu.Unlock()
		if e != nil {
			failure(w, 400, e)
			return
		}
		b.configureArtwork(next)
		jsonOut(w, map[string]any{"configured": b.AppleMusic.Configured(), "storefront": next.AppleMusicStorefront})
	})
	mux.HandleFunc("DELETE /api/artwork/apple-music", func(w http.ResponseWriter, r *http.Request) {
		if e := b.AppleMusic.ConfigureToken(""); e != nil {
			failure(w, 500, e)
			return
		}
		b.configureArtwork(b.featureSnapshot())
		jsonOut(w, map[string]bool{"configured": false})
	})
	mux.HandleFunc("PUT /api/artwork/signature", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			BaseURL string  `json:"baseUrl"`
			APIKey  *string `json:"apiKey"`
		}
		if decode(r, &v) != nil || safeSignatureURL(v.BaseURL) != nil || v.APIKey != nil && (len(*v.APIKey) > 4096 || strings.ContainsAny(*v.APIKey, "\r\n")) {
			failure(w, 400, errors.New("signature API configuration invalid"))
			return
		}
		if v.APIKey != nil {
			if e := b.Store.SaveSecret("artwork-signature", *v.APIKey); e != nil {
				failure(w, 500, e)
				return
			}
		}
		b.mu.Lock()
		next := b.Features
		next.SignatureBaseURL = strings.TrimRight(v.BaseURL, "/")
		e := next.Validate()
		if e == nil {
			e = b.persistArtworkFeatures(next)
		}
		if e == nil {
			b.Features = next
		}
		b.mu.Unlock()
		if e != nil {
			failure(w, 400, e)
			return
		}
		jsonOut(w, map[string]bool{"configured": true})
	})
	mux.HandleFunc("DELETE /api/artwork/signature", func(w http.ResponseWriter, r *http.Request) {
		if e := b.Store.DeleteSecret("artwork-signature"); e != nil {
			failure(w, 500, e)
			return
		}
		b.mu.Lock()
		next := b.Features
		next.SignatureBaseURL = ""
		e := b.persistArtworkFeatures(next)
		if e == nil {
			b.Features = next
		}
		b.mu.Unlock()
		if e != nil {
			failure(w, 500, e)
			return
		}
		jsonOut(w, map[string]bool{"configured": false})
	})
	mux.HandleFunc("GET /api/artwork", func(w http.ResponseWriter, r *http.Request) {
		duration, _ := strconv.Atoi(r.URL.Query().Get("duration"))
		q := artwork.Query{ID: r.URL.Query().Get("id"), Title: r.URL.Query().Get("title"), Artist: r.URL.Query().Get("artist"), Album: r.URL.Query().Get("album"), Thumbnail: r.URL.Query().Get("thumbnail"), DurationSeconds: duration, ArtistOnly: r.URL.Query().Get("kind") == "artist"}
		if len(q.Title) > 500 || len(q.Artist) > 500 || len(q.Album) > 500 || duration < 0 || duration > 86400 {
			failure(w, 400, errors.New("artwork lookup metadata invalid"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		result, statuses := b.Artwork.Lookup(ctx, q)
		f := b.featureSnapshot()
		autoMetered := b.AutoMetered()
		effectiveMetered := f.IsMetered(autoMetered)
		var signStatus artwork.Status
		if effectiveMetered && f.ArtworkDisableOnMetered {
			signStatus = artwork.Status{Provider: "signature", Enabled: false, State: "metered-disabled"}
		} else if f.SignatureBaseURL != "" && q.Artist != "" {
			var key string
			_ = b.Store.LoadSecret("artwork-signature", &key)
			signature, e := b.Signature.Lookup(ctx, f.SignatureBaseURL, q.Artist, key)
			if e == nil {
				result.SignatureURL = signature
				signStatus = artwork.Status{Provider: "signature", Enabled: true, State: "ok"}
			} else {
				state := "failed"
				if errors.Is(e, artwork.ErrNotConfigured) {
					state = "configuration-required"
				}
				signStatus = artwork.Status{Provider: "signature", Enabled: true, State: state, Error: e.Error()}
			}
		} else {
			signStatus = artwork.Status{Provider: "signature", Enabled: false, State: "not-configured"}
		}
		statuses = append(statuses, signStatus)
		jsonOut(w, map[string]any{
			"result":            result,
			"statuses":          statuses,
			"fallbackThumbnail": q.Thumbnail,
			"meteredMode":       f.EffectiveMeteredMode(),
			"autoMetered":       autoMetered,
			"effectiveMetered":  effectiveMetered,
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
