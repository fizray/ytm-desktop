package app

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strings"

	"ytmusic-desktop/internal/integrations"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/scrobble"
)

func (b *Backend) featureSnapshot() Features { b.mu.Lock(); defer b.mu.Unlock(); return b.Features }
func (b *Backend) installFeaturesLocked(next Features) {
	if b.Features.ListenBrainzEnabled != next.ListenBrainzEnabled {
		b.lbEnabledRevision++
	}
	b.Features = next
}
func (b *Backend) listenBrainzStateLocked() scrobble.ListeningState {
	state := b.ListenBrainz.ListeningState()
	state.Active = state.Active && b.Features.ListenBrainzEnabled
	state.EnabledRevision = b.lbEnabledRevision
	return state
}
func (b *Backend) flushListenBrainz(ctx context.Context) {
	if b.featureSnapshot().ListenBrainzEnabled {
		b.ListenBrainz.Flush(ctx)
	}
}
func (b *Backend) listenBrainzPlayingNow(ctx context.Context, track model.Item) {
	f := b.featureSnapshot()
	if f.ListenBrainzEnabled {
		b.ListenBrainz.SubmitPlayingNow(ctx, primaryArtist(track, f.ScrobblePrimaryArtist))
	}
}

var featuredArtistMarker = regexp.MustCompile(`(?i)[\s\p{Zs}]+(?:\([\s\p{Zs}]*)?(?:feat\.?|featuring|ft\.?)[\s\p{Zs}]+`)

func primaryArtist(t model.Item, primary bool) model.Item {
	if primary {
		if span := featuredArtistMarker.FindStringIndex(t.Artist); span != nil && span[0] > 0 {
			t.Artist = strings.TrimSpace(t.Artist[:span[0]])
		}
	}
	return t
}

func (b *Backend) updateDiscord(ctx context.Context, f Features, p *playSession) {
	if b.Discord == nil {
		return
	}
	if !f.DiscordEnabled || f.DiscordClientID == "" {
		b.Discord.Clear()
		return
	}
	var track model.Item
	var pos float64
	playing := false
	if p != nil {
		track = primaryArtist(p.Track, f.ScrobblePrimaryArtist)
		pos = p.Position
		playing = p.Playing
	}
	state, _ := b.Store.State()
	b.Discord.Set(ctx, integrations.DiscordPresence{ClientID: f.DiscordClientID, Choice: f.DiscordActivity, Playing: playing, Track: track, Position: pos, ShowButtons: f.DiscordShowButtons, Quality: state.Quality})
}
func (b *Backend) persistFeaturesLocked(next Features) error {
	if err := next.Validate(); err != nil {
		return err
	}
	if err := b.Store.Write("features.json", next); err != nil {
		return err
	}
	b.installFeaturesLocked(next)
	return nil
}
func (b *Backend) registerIntegrationRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/integrations", func(w http.ResponseWriter, r *http.Request) {
		f := b.featureSnapshot()
		jsonOut(w, map[string]any{"lastfm": b.LastFM.Status(), "listenbrainz": b.ListenBrainz.Status(), "discord": b.Discord.Status(), "preferences": map[string]any{"listenBrainzEnabled": f.ListenBrainzEnabled, "discordEnabled": f.DiscordEnabled, "discordClientId": f.DiscordClientID, "discordActivity": f.DiscordActivity, "discordShowButtons": f.DiscordShowButtons, "scrobbleMinTrackSeconds": f.ScrobbleMinTrackSeconds, "scrobbleMinListenedSeconds": f.ScrobbleMinListenedSeconds, "scrobbleMinPercent": f.ScrobbleMinPercent, "scrobblePrimaryArtist": f.ScrobblePrimaryArtist}})
	})
	mux.HandleFunc("PUT /api/integrations/listenbrainz", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Token   string `json:"token"`
			Enabled *bool  `json:"enabled"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("ListenBrainz configuration invalid"))
			return
		}
		if v.Token != "" {
			if err := b.ListenBrainz.Configure(v.Token); err != nil {
				failure(w, 400, err)
				return
			}
		}
		if v.Enabled != nil {
			b.mu.Lock()
			next := b.Features
			next.ListenBrainzEnabled = *v.Enabled
			err := b.persistFeaturesLocked(next)
			b.mu.Unlock()
			if err != nil {
				failure(w, 400, err)
				return
			}
		}
		jsonOut(w, b.ListenBrainz.Status())
	})
	mux.HandleFunc("POST /api/integrations/listenbrainz/pause", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Paused bool `json:"paused"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("Pause state invalid"))
			return
		}
		if err := b.ListenBrainz.Pause(v.Paused); err != nil {
			failure(w, 500, err)
			return
		}
		jsonOut(w, b.ListenBrainz.Status())
	})
	mux.HandleFunc("DELETE /api/integrations/listenbrainz", func(w http.ResponseWriter, r *http.Request) {
		if err := b.ListenBrainz.Disconnect(); err != nil {
			failure(w, 500, err)
			return
		}
		b.mu.Lock()
		next := b.Features
		next.ListenBrainzEnabled = false
		err := b.persistFeaturesLocked(next)
		b.mu.Unlock()
		if err != nil {
			failure(w, 500, err)
			return
		}
		jsonOut(w, b.ListenBrainz.Status())
	})
	mux.HandleFunc("PUT /api/integrations/discord", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Enabled     bool   `json:"enabled"`
			ClientID    string `json:"clientId"`
			Activity    string `json:"activity"`
			ShowButtons bool   `json:"showButtons"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("Discord configuration invalid"))
			return
		}
		if len(v.ClientID) > 32 || strings.TrimSpace(v.ClientID) != v.ClientID {
			failure(w, 400, errors.New("Discord application ID invalid"))
			return
		}
		b.mu.Lock()
		next := b.Features
		next.DiscordEnabled = v.Enabled
		next.DiscordClientID = v.ClientID
		next.DiscordActivity = v.Activity
		next.DiscordShowButtons = v.ShowButtons
		err := b.persistFeaturesLocked(next)
		b.mu.Unlock()
		if err != nil {
			failure(w, 400, err)
			return
		}
		b.mu.Lock()
		p := b.play
		var snapshot *playSession
		if p != nil {
			cp := *p
			snapshot = &cp
		}
		b.mu.Unlock()
		b.updateDiscord(r.Context(), next, snapshot)
		jsonOut(w, b.Discord.Status())
	})
}
