package app

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
	"ytmusic-desktop/internal/artwork"
	"ytmusic-desktop/internal/auth"
	"ytmusic-desktop/internal/integrations"
	"ytmusic-desktop/internal/lyrics"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/music"
	"ytmusic-desktop/internal/scrobble"
	"ytmusic-desktop/internal/store"
	"ytmusic-desktop/internal/winmedia"
)

type WindowControls struct {
	Minimise       func()
	ToggleMaximise func()
	Close          func()
	IsMaximised    func() bool
}

type Backend struct {
	Store             *store.Store
	Music             *music.Client
	Resolver          *music.Resolver
	ImageCache        *music.DiskCache
	ImageHTTP         *http.Client
	Browser           *auth.Browser
	LastFM            *scrobble.Manager
	ListenBrainz      *integrations.ListenBrainz
	Discord           *integrations.Discord
	History           *music.History
	LocalHistory      *store.ListeningHistoryStore
	Features          Features
	lbEnabledRevision uint64
	Lyrics            *lyrics.Service
	Translator        *lyrics.Translator
	Artwork           *artwork.Service
	AppleMusic        *artwork.AppleMusic
	Genres            *artwork.MusicBrainz
	mu                sync.Mutex
	backupMu          sync.Mutex
	historyMu         sync.RWMutex
	play              *playSession
	authMu            sync.Mutex
	Quit              func()
	Window            *WindowControls
	NativeMedia       *winmedia.Bridge
	NativeAudio       nativeAudioController
}

func musicText(v any) string {
	switch x := v.(type) {
	case map[string]any:
		if t, ok := x["text"].(map[string]any); ok {
			if s, ok := t["simpleText"].(string); ok {
				return s
			}
			if runs, ok := t["runs"].([]any); ok {
				var b strings.Builder
				for _, v := range runs {
					if m, ok := v.(map[string]any); ok {
						b.WriteString(fmt.Sprint(m["text"]))
					}
				}
				return b.String()
			}
		}
		for _, child := range x {
			if s := musicText(child); s != "" {
				return s
			}
		}
	case []any:
		for _, child := range x {
			if s := musicText(child); s != "" {
				return s
			}
		}
	}
	return ""
}

type playSession struct {
	ID                string
	Track             model.Item
	Timestamp         int64
	Last              time.Time
	Position          float64
	Playing           bool
	Listened          float64
	Submitted         bool
	LBSubmitted       bool
	Excluded          bool
	LastFMClock       scrobble.ListeningClock
	ListenBrainzClock scrobble.ListeningClock
}

func New(dir string) (*Backend, error) {
	s, err := store.New(dir)
	if err != nil {
		return nil, err
	}
	c := music.New()
	var session music.Session
	if e := s.LoadSecret("google", &session); e == nil {
		c.SetSession(session)
	} else if !os.IsNotExist(e) {
		return nil, errors.New("Sesi tersimpan tidak dapat dibuka dengan akun Windows ini")
	}
	features := DefaultFeatures()
	if e := s.Read("features.json", &features); e != nil && !os.IsNotExist(e) {
		return nil, e
	}
	var artworkPrefs ArtworkPreferences
	if e := s.Read("artwork-preferences.json", &artworkPrefs); e == nil {
		if artworkPrefs.Validate() != nil {
			return nil, errors.New("invalid artwork preferences")
		}
		artworkPrefs.apply(&features)
	} else if !os.IsNotExist(e) {
		return nil, e
	}
	if features.AudioCacheBytes == 0 {
		features.AudioCacheBytes = 512 << 20
	}
	if features.ImageCacheBytes == 0 {
		features.ImageCacheBytes = 128 << 20
	}
	if features.AppleMusicStorefront == "" {
		features.AppleMusicStorefront = "us"
	}
	normalizeFeatures(&features)
	if e := features.Validate(); e != nil {
		return nil, e
	}
	resolver := music.NewResolver(c)
	cache, e := music.NewDiskCache(s.Dir+string(os.PathSeparator)+"cache-audio", features.AudioCacheBytes)
	if e != nil {
		return nil, e
	}
	resolver.SetDiskCache(cache)
	imageCache, e := music.NewDiskCache(s.Dir+string(os.PathSeparator)+"cache-images", features.ImageCacheBytes)
	if e != nil {
		return nil, e
	}
	local, e := store.OpenListeningHistory(s.Dir + string(os.PathSeparator) + "listening-history.json")
	if e != nil {
		return nil, e
	}
	lyricsService := lyrics.New([]lyrics.Provider{lyrics.LRCLIB{}, lyrics.PlainProvider{Fetch: func(ctx context.Context, t lyrics.Track) (string, error) { return ytmLyricsFetch(ctx, c, t) }}}, lyrics.Config{Priority: features.LyricsProviders, Disabled: features.LyricsDisabled, PreferWords: features.LyricsPreferWords, Offset: 0})
	translator := lyrics.NewTranslator(s)
	apple := artwork.NewAppleMusic()
	apple.SetStorefront(features.AppleMusicStorefront)
	spotify := artwork.NewSpotifyCanvas(s)
	art := artwork.New([]artwork.Provider{apple, artwork.NewTidalCanvas(), spotify}, artwork.Config{Priority: features.ArtworkProviders, Disabled: features.ArtworkDisabled})
	return &Backend{Store: s, Music: c, Resolver: resolver, ImageCache: imageCache, ImageHTTP: imageClient(), Browser: &auth.Browser{Dir: s.Dir}, LastFM: scrobble.New(s), ListenBrainz: integrations.NewListenBrainz(s), Discord: integrations.NewDiscord(), History: music.NewHistory(c), LocalHistory: local, Features: features, Lyrics: lyricsService, Translator: translator, Artwork: art, AppleMusic: apple, Genres: artwork.NewMusicBrainz()}, nil
}
func (b *Backend) Run(ctx context.Context) {
	go func() { _ = b.Music.Bootstrap(ctx) }()
	go func() {
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				b.LastFM.Flush(context.Background())
				b.flushListenBrainz(context.Background())
				b.Discord.Clear()
				return
			case <-ticker.C:
				b.LastFM.Flush(ctx)
				b.flushListenBrainz(ctx)
			}
		}
	}()
}
func jsonOut(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(v)
}
func failure(w http.ResponseWriter, status int, err error) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
}
func decode(r *http.Request, v any) error {
	defer r.Body.Close()
	d := json.NewDecoder(io.LimitReader(r.Body, 2<<20))
	d.DisallowUnknownFields()
	return d.Decode(v)
}
func openURL(raw string) error {
	if !strings.HasPrefix(raw, "https://www.last.fm/api/auth/?") {
		return errors.New("Alamat autentikasi tidak diizinkan")
	}
	cmd := exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", raw)
	if err := cmd.Start(); err != nil {
		return err
	}
	go cmd.Wait()
	return nil
}
func (b *Backend) Handler(assets http.Handler) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/image", func(w http.ResponseWriter, r *http.Request) {
		raw := r.URL.Query().Get("url")
		ctx, cancel := context.WithTimeout(r.Context(), 9*time.Second)
		defer cancel()
		client := b.ImageHTTP
		if client == nil {
			client = imageClient()
		}
		data, mime, e := cacheImage(ctx, b.ImageCache, client, raw)
		if e != nil {
			failure(w, 400, e)
			return
		}
		w.Header().Set("Content-Type", mime)
		w.Header().Set("Cache-Control", "private, max-age=86400")
		_, _ = w.Write(data)
	})
	b.registerCatalog(mux)
	b.registerListenAgainPins(mux)
	b.registerIntegrationRoutes(mux)
	b.registerLyricsRoutes(mux)
	b.registerArtworkRoutes(mux)
	mux.HandleFunc("GET /api/lyrics", func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("id")
		title := r.URL.Query().Get("title")
		artist := r.URL.Query().Get("artist")
		album := r.URL.Query().Get("album")
		duration, _ := strconv.Atoi(r.URL.Query().Get("duration"))
		if len(title) > 500 || len(artist) > 500 || len(album) > 500 || duration < 0 || duration > 86400 {
			failure(w, 400, errors.New("Metadata lagu tidak valid"))
			return
		}
		selected := r.URL.Query().Get("provider")
		doc, statuses, e := b.Lyrics.Lookup(r.Context(), lyrics.Track{ID: id, Title: title, Artist: artist, Album: album, Duration: time.Duration(duration) * time.Second}, selected)
		if e != nil {
			w.WriteHeader(502)
			jsonOut(w, map[string]any{"document": nil, "statuses": statuses, "error": "Lirik tidak tersedia"})
			return
		}
		jsonOut(w, map[string]any{"document": doc, "statuses": statuses})
	})
	mux.HandleFunc("GET /api/preferences", func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		v := b.Features
		b.mu.Unlock()
		jsonOut(w, v)
	})
	mux.HandleFunc("PUT /api/preferences", func(w http.ResponseWriter, r *http.Request) {
		var v Features
		raw, e := io.ReadAll(io.LimitReader(r.Body, 2<<20))
		_ = r.Body.Close()
		provided := map[string]json.RawMessage{}
		if e != nil || json.Unmarshal(raw, &provided) != nil {
			failure(w, 400, errors.New("Pengaturan tidak valid"))
			return
		}
		for _, legacyKey := range []string{"artworkDisableOnMetered", "artworkMetered", "artworkMeteredMode", "signatureBaseUrl"} {
			delete(provided, legacyKey)
		}
		sanitized, e := json.Marshal(provided)
		d := json.NewDecoder(bytes.NewReader(sanitized))
		d.DisallowUnknownFields()
		if e != nil || d.Decode(&v) != nil {
			failure(w, 400, errors.New("Pengaturan tidak valid"))
			return
		}
		b.mu.Lock()
		previous := b.Features
		b.mu.Unlock()
		preserveOmittedFeatures(&v, previous, provided)
		normalizeFeatures(&v)
		if v.Validate() != nil {
			failure(w, 400, errors.New("Pengaturan tidak valid"))
			return
		}
		if e := b.Resolver.SetAudioCacheLimit(v.AudioCacheBytes); e != nil {
			failure(w, 400, e)
			return
		}
		if e := b.ImageCache.SetLimit(v.ImageCacheBytes); e != nil {
			_ = b.Resolver.SetAudioCacheLimit(previous.AudioCacheBytes)
			failure(w, 400, e)
			return
		}
		if e := b.persistArtworkFeatures(v); e != nil {
			_ = b.Resolver.SetAudioCacheLimit(previous.AudioCacheBytes)
			_ = b.ImageCache.SetLimit(previous.ImageCacheBytes)
			failure(w, 500, e)
			return
		}
		b.mu.Lock()
		b.installFeaturesLocked(v)
		b.mu.Unlock()
		b.configureLyrics(v)
		b.configureArtwork(v)
		jsonOut(w, v)
	})
	mux.HandleFunc("GET /api/cache", func(w http.ResponseWriter, r *http.Request) {
		used, max, e := b.Resolver.DiskCacheUsage()
		if e != nil {
			failure(w, 500, e)
			return
		}
		imageUsed, imageMax, ie := b.ImageCache.Usage()
		if ie != nil {
			failure(w, 500, ie)
			return
		}
		jsonOut(w, map[string]any{"audio": map[string]int64{"usedBytes": used, "maxBytes": max}, "images": map[string]int64{"usedBytes": imageUsed, "maxBytes": imageMax}})
	})
	mux.HandleFunc("GET /api/cache/items", func(w http.ResponseWriter, r *http.Request) {
		items, e := b.Resolver.DiskCacheItems()
		if e != nil {
			failure(w, 500, e)
			return
		}
		jsonOut(w, map[string]any{"items": items})
	})
	mux.HandleFunc("DELETE /api/cache", func(w http.ResponseWriter, r *http.Request) {
		namespace := r.URL.Query().Get("namespace")
		if namespace == "" {
			namespace = "all"
		}
		if namespace != "all" && namespace != "audio" && namespace != "images" {
			failure(w, 400, errors.New("cache namespace invalid"))
			return
		}
		if namespace == "all" || namespace == "audio" {
			if e := b.Resolver.ClearDiskCache(); e != nil {
				failure(w, 500, e)
				return
			}
		}
		if namespace == "all" || namespace == "images" {
			if e := b.ImageCache.Clear(); e != nil {
				failure(w, 500, e)
				return
			}
		}
		jsonOut(w, map[string]any{"ok": true, "namespace": namespace})
	})
	mux.HandleFunc("GET /api/listening", func(w http.ResponseWriter, r *http.Request) {
		b.historyMu.RLock()
		defer b.historyMu.RUnlock()
		jsonOut(w, b.LocalHistory.Snapshot())
	})
	mux.HandleFunc("GET /api/backup", func(w http.ResponseWriter, r *http.Request) {
		b.backupMu.Lock()
		defer b.backupMu.Unlock()
		state, e := b.Store.State()
		if e != nil {
			failure(w, 500, e)
			return
		}
		b.historyMu.RLock()
		history, e := b.LocalHistory.Export()
		b.historyMu.RUnlock()
		if e != nil {
			failure(w, 500, e)
			return
		}
		b.mu.Lock()
		features := b.Features
		b.mu.Unlock()
		jsonOut(w, map[string]any{"version": 1, "state": state, "listeningHistory": json.RawMessage(history), "features": features, "artworkPreferences": artworkPreferencesFrom(features)})
	})
	mux.HandleFunc("POST /api/backup", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Version            int             `json:"version"`
			State              model.State     `json:"state"`
			ListeningHistory   json.RawMessage `json:"listeningHistory"`
			Features           Features        `json:"features"`
			ArtworkPreferences json.RawMessage `json:"artworkPreferences"`
			SearchHistory      json.RawMessage `json:"searchHistory"`
		}
		if decode(r, &v) != nil || v.Version != 1 || store.ValidateState(v.State) != nil || len(v.ListeningHistory) == 0 || v.Features.Validate() != nil {
			failure(w, 400, errors.New("Berkas backup tidak valid"))
			return
		}
		validationDir, e := os.MkdirTemp("", "ytmd-backup-validation-")
		if e != nil {
			failure(w, 500, e)
			return
		}
		defer os.RemoveAll(validationDir)
		tmp, e := store.OpenListeningHistory(validationDir + string(os.PathSeparator) + "history.json")
		if e != nil {
			failure(w, 500, e)
			return
		}
		if e = tmp.Import(v.ListeningHistory); e != nil {
			failure(w, 400, e)
			return
		}
		newArtworkPrefsPresent := len(v.ArtworkPreferences) > 0
		var artworkPrefs ArtworkPreferences
		if newArtworkPrefsPresent {
			if string(v.ArtworkPreferences) == "null" {
				failure(w, 400, errors.New("artwork preferences invalid"))
				return
			}
			if e = json.Unmarshal(v.ArtworkPreferences, &artworkPrefs); e != nil || artworkPrefs.Validate() != nil {
				failure(w, 400, errors.New("artwork preferences invalid"))
				return
			}
			artworkPrefs.apply(&v.Features)
		}
		if newArtworkPrefsPresent && v.Features.Validate() != nil {
			failure(w, 400, errors.New("Berkas backup tidak valid"))
			return
		}
		b.backupMu.Lock()
		defer b.backupMu.Unlock()
		oldState, e := b.Store.State()
		if e != nil {
			failure(w, 500, e)
			return
		}
		b.historyMu.Lock()
		defer b.historyMu.Unlock()
		b.mu.Lock()
		defer b.mu.Unlock()
		oldFeatures := b.Features
		if !newArtworkPrefsPresent {
			artworkPrefs = artworkPreferencesFrom(oldFeatures)
			artworkPrefs.apply(&v.Features)
		}
		normalizeFeatures(&v.Features)
		if v.Features.Validate() != nil {
			failure(w, 400, errors.New("Berkas backup tidak valid"))
			return
		}
		if e = b.Resolver.SetAudioCacheLimit(v.Features.AudioCacheBytes); e == nil {
			e = b.ImageCache.SetLimit(v.Features.ImageCacheBytes)
		}
		if e != nil {
			_ = b.Resolver.SetAudioCacheLimit(oldFeatures.AudioCacheBytes)
			_ = b.ImageCache.SetLimit(oldFeatures.ImageCacheBytes)
			failure(w, 500, e)
			return
		}
		if e = b.Store.WriteBatch(map[string]any{"state.json": v.State, "features.json": v.Features, "artwork-preferences.json": artworkPreferencesFrom(v.Features)}); e != nil {
			_ = b.Resolver.SetAudioCacheLimit(oldFeatures.AudioCacheBytes)
			_ = b.ImageCache.SetLimit(oldFeatures.ImageCacheBytes)
			failure(w, 500, e)
			return
		}
		if e = b.LocalHistory.Import(v.ListeningHistory); e != nil {
			rollbackErr := b.Store.WriteBatch(map[string]any{"state.json": oldState, "features.json": oldFeatures, "artwork-preferences.json": artworkPreferencesFrom(oldFeatures)})
			_ = b.Resolver.SetAudioCacheLimit(oldFeatures.AudioCacheBytes)
			_ = b.ImageCache.SetLimit(oldFeatures.ImageCacheBytes)
			if rollbackErr != nil {
				e = errors.Join(e, rollbackErr)
			}
			failure(w, 500, e)
			return
		}
		b.installFeaturesLocked(v.Features)
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/native-media", func(w http.ResponseWriter, r *http.Request) {
		var s winmedia.State
		if decode(r, &s) != nil || len(s.Title) > 1000 || len(s.Artist) > 1000 {
			failure(w, 400, errors.New("Status media tidak valid"))
			return
		}
		if b.NativeMedia != nil {
			b.NativeMedia.Update(s)
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("GET /api/window/state", func(w http.ResponseWriter, r *http.Request) {
		desktop := b.Window != nil
		maximized := desktop && b.Window.IsMaximised != nil && b.Window.IsMaximised()
		jsonOut(w, map[string]bool{"desktop": desktop, "maximized": maximized})
	})
	mux.HandleFunc("POST /api/window/minimize", func(w http.ResponseWriter, r *http.Request) {
		if b.Window != nil && b.Window.Minimise != nil {
			b.Window.Minimise()
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/window/toggle-maximize", func(w http.ResponseWriter, r *http.Request) {
		if b.Window != nil && b.Window.ToggleMaximise != nil {
			b.Window.ToggleMaximise()
		}
		maximized := b.Window != nil && b.Window.IsMaximised != nil && b.Window.IsMaximised()
		jsonOut(w, map[string]bool{"ok": true, "maximized": maximized})
	})
	mux.HandleFunc("POST /api/window/close", func(w http.ResponseWriter, r *http.Request) {
		if b.Window != nil && b.Window.Close != nil {
			b.Window.Close()
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("GET /api/status", func(w http.ResponseWriter, r *http.Request) {
		s := b.Music.Session()
		var mediaStatus winmedia.Status
		if b.NativeMedia != nil {
			mediaStatus = b.NativeMedia.Status()
		}
		jsonOut(w, map[string]any{"nativeMedia": mediaStatus, "google": map[string]any{"connected": s.Cookies != "" && !b.Music.Expired(), "expired": b.Music.Expired(), "name": s.Name}, "lastfm": b.LastFM.Status(), "history": b.History.Status(), "version": "0.1.0"})
	})
	mux.HandleFunc("GET /api/state", func(w http.ResponseWriter, r *http.Request) {
		s, e := b.Store.State()
		if e != nil {
			failure(w, 500, e)
			return
		}
		for i := range s.Queue {
			s.Queue[i] = model.NormalizeItem(s.Queue[i])
		}
		jsonOut(w, s)
	})
	mux.HandleFunc("PUT /api/state", func(w http.ResponseWriter, r *http.Request) {
		var s model.State
		if e := decode(r, &s); e != nil {
			failure(w, 400, errors.New("Keadaan pemutar tidak valid"))
			return
		}
		if e := store.ValidateState(s); e != nil {
			failure(w, 400, e)
			return
		}
		for i := range s.Queue {
			s.Queue[i] = model.NormalizeItem(s.Queue[i])
		}
		if e := b.Store.Write("state.json", s); e != nil {
			failure(w, 500, errors.New("Queue gagal disimpan"))
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/google/start", func(w http.ResponseWriter, r *http.Request) {
		if e := b.Browser.Start(); e != nil {
			failure(w, 409, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/google/complete", b.completeGoogle)
	mux.HandleFunc("POST /api/google/cancel", func(w http.ResponseWriter, r *http.Request) {
		b.authMu.Lock()
		defer b.authMu.Unlock()
		if e := b.Browser.Close(); e != nil {
			failure(w, 500, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/google/logout", func(w http.ResponseWriter, r *http.Request) {
		b.authMu.Lock()
		defer b.authMu.Unlock()
		if e := b.Browser.Close(); e != nil {
			failure(w, 500, e)
			return
		}
		if e := b.Store.DeleteSecret("google"); e != nil {
			failure(w, 500, e)
			return
		}
		b.Music.SetSession(music.Session{})
		b.History.Reset()
		b.mu.Lock()
		b.play = nil
		b.mu.Unlock()
		s, e := b.Store.State()
		if e != nil {
			failure(w, 500, e)
			return
		}
		s.Queue = []model.Item{}
		s.Index = -1
		s.Position = 0
		if e = b.Store.Write("state.json", s); e != nil {
			failure(w, 500, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("GET /api/search", func(w http.ResponseWriter, r *http.Request) {
		q := strings.TrimSpace(r.URL.Query().Get("q"))
		if q == "" || len(q) > 300 {
			failure(w, 400, errors.New("Isi pencarian antara 1 dan 300 karakter"))
			return
		}
		body := map[string]any{"query": q}
		if p := music.SearchParams(r.URL.Query().Get("kind")); p != "" {
			body["params"] = p
		}
		raw, e := b.Music.Request(r.Context(), "search", body)
		if e != nil {
			failure(w, 502, e)
			return
		}
		jsonOut(w, music.ParsePage(raw, "Hasil pencarian", b.Music.Session().Cookies != ""))
	})
	mux.HandleFunc("GET /api/browse", func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("id")
		params := r.URL.Query().Get("params")
		if len(params) > 30000 {
			failure(w, 400, errors.New("Browse params terlalu panjang"))
			return
		}
		if len(id) > 250 || !regexp.MustCompile(`^[A-Za-z0-9_-]+$`).MatchString(id) {
			failure(w, 400, errors.New("Koleksi tidak valid"))
			return
		}
		personal := b.Music.Session().Cookies != ""
		if strings.HasPrefix(id, "FEmusic_library") && !personal {
			failure(w, 401, errors.New("Masuk Google untuk membuka koleksi akun"))
			return
		}
		payload := map[string]any{"browseId": id}
		if params != "" {
			payload["params"] = params
		}
		raw, e := b.Music.Request(r.Context(), "browse", payload)
		if e != nil {
			failure(w, 502, e)
			return
		}
		page := music.ParsePage(raw, "Pilihan musik", personal)
		music.EnsureAlbumBrowseMetadata(&page, raw, id)
		if id == "VLLM" {
			for i := range page.Items {
				page.Items[i].Liked = true
			}
			for s := range page.Shelves {
				for i := range page.Shelves[s].Items {
					page.Shelves[s].Items[i].Liked = true
				}
			}
		}
		jsonOut(w, page)
	})
	mux.HandleFunc("GET /api/continue", func(w http.ResponseWriter, r *http.Request) {
		endpoint := r.URL.Query().Get("endpoint")
		token := r.URL.Query().Get("token")
		if (endpoint != "browse" && endpoint != "search") || token == "" || len(token) > 30000 {
			failure(w, 400, errors.New("Halaman lanjutan tidak valid"))
			return
		}
		raw, e := b.Music.Request(r.Context(), endpoint, map[string]any{"continuation": token})
		if e != nil {
			failure(w, 502, e)
			return
		}
		jsonOut(w, music.ParsePage(raw, "Musik lainnya", b.Music.Session().Cookies != ""))
	})
	mux.HandleFunc("GET /api/radio", func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("id")
		if !validVideo(id) {
			failure(w, 400, errors.New("Lagu tidak valid"))
			return
		}
		raw, e := b.Music.Request(r.Context(), "next", map[string]any{"videoId": id, "playlistId": "RDAMVM" + id, "isAudioOnly": true})
		if e != nil {
			failure(w, 502, e)
			return
		}
		p := music.ParsePage(raw, "Rekomendasi lanjutan", b.Music.Session().Cookies != "")
		for i := range p.Items {
			p.Items[i].Recommended = true
		}
		jsonOut(w, p)
	})
	mux.HandleFunc("GET /api/like", func(w http.ResponseWriter, r *http.Request) {
		if b.Music.Session().Cookies == "" || b.Music.Expired() {
			failure(w, 401, errors.New("Masuk Google untuk memeriksa like"))
			return
		}
		id := r.URL.Query().Get("id")
		if !validVideo(id) {
			failure(w, 400, errors.New("Lagu tidak valid"))
			return
		}
		raw, err := b.Music.Request(r.Context(), "next", map[string]any{"videoId": id, "isAudioOnly": true})
		if err != nil {
			failure(w, 502, err)
			return
		}
		liked, known := music.ParseTrackLike(raw, id)
		jsonOut(w, map[string]bool{"liked": liked, "known": known})
	})
	mux.HandleFunc("POST /api/like", func(w http.ResponseWriter, r *http.Request) {
		if b.Music.Session().Cookies == "" {
			failure(w, 401, errors.New("Masuk Google untuk menyukai lagu"))
			return
		}
		var v struct {
			ID    string `json:"id"`
			Liked bool   `json:"liked"`
		}
		if decode(r, &v) != nil || !validVideo(v.ID) {
			failure(w, 400, errors.New("Lagu tidak valid"))
			return
		}
		endpoint := "like/removelike"
		if v.Liked {
			endpoint = "like/like"
		}
		_, e := b.Music.Request(r.Context(), endpoint, map[string]any{"target": map[string]any{"videoId": v.ID}})
		if e != nil {
			failure(w, 502, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/playlist/add", func(w http.ResponseWriter, r *http.Request) {
		if b.Music.Session().Cookies == "" {
			failure(w, 401, errors.New("Masuk Google untuk mengubah playlist"))
			return
		}
		var v struct {
			PlaylistID string `json:"playlistId"`
			VideoID    string `json:"videoId"`
		}
		if decode(r, &v) != nil || !validVideo(v.VideoID) || len(v.PlaylistID) > 200 || v.PlaylistID == "" {
			failure(w, 400, errors.New("Playlist tidak valid"))
			return
		}
		_, e := b.Music.Request(r.Context(), "browse/edit_playlist", map[string]any{"playlistId": strings.TrimPrefix(v.PlaylistID, "VL"), "actions": []any{map[string]any{"action": "ACTION_ADD_VIDEO", "addedVideoId": v.VideoID}}})
		if e != nil {
			failure(w, 502, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/playlist/remove", func(w http.ResponseWriter, r *http.Request) {
		if b.Music.Session().Cookies == "" {
			failure(w, 401, errors.New("Masuk Google untuk mengubah playlist"))
			return
		}
		var v struct {
			PlaylistID string `json:"playlistId"`
			VideoID    string `json:"videoId"`
			SetVideoID string `json:"setVideoId"`
		}
		if decode(r, &v) != nil || !validVideo(v.VideoID) || v.SetVideoID == "" || len(v.SetVideoID) > 300 || v.PlaylistID == "" || len(v.PlaylistID) > 200 {
			failure(w, 400, errors.New("Item playlist tidak valid"))
			return
		}
		_, err := b.Music.Request(r.Context(), "browse/edit_playlist", map[string]any{"playlistId": strings.TrimPrefix(v.PlaylistID, "VL"), "actions": []any{map[string]any{"action": "ACTION_REMOVE_VIDEO", "removedVideoId": v.VideoID, "setVideoId": v.SetVideoID}}})
		if err != nil {
			failure(w, 502, err)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/resolve", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			ID      string `json:"id"`
			Quality string `json:"quality"`
		}
		if decode(r, &v) != nil || !validVideo(v.ID) {
			failure(w, 400, errors.New("Lagu tidak valid"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		s, e := b.Resolver.Resolve(ctx, v.ID, v.Quality)
		if e != nil {
			failure(w, 502, e)
			return
		}
		jsonOut(w, s)
	})
	mux.HandleFunc("POST /api/native-audio/start", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			ID       string  `json:"id"`
			Quality  string  `json:"quality"`
			Position float64 `json:"position"`
		}
		if decode(r, &v) != nil || !validVideo(v.ID) {
			failure(w, 400, errors.New("Lagu tidak valid"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), nativeAudioRequestTimeout())
		defer cancel()
		stream, err := b.Resolver.Resolve(ctx, v.ID, v.Quality)
		if err == nil {
			err = b.NativeAudio.start(stream.URL, stream.Duration, v.Position)
			if err == nil {
				b.NativeAudio.setStreamInfo(stream.Mime, stream.Bitrate, stream.SampleRate, stream.Channels)
			}
		}
		if err != nil {
			failure(w, 502, err)
			return
		}
		jsonOut(w, b.NativeAudio.snapshot())
	})
	mux.HandleFunc("POST /api/native-audio/stop", func(w http.ResponseWriter, r *http.Request) {
		b.NativeAudio.stop()
		jsonOut(w, b.NativeAudio.snapshot())
	})
	mux.HandleFunc("POST /api/native-audio/pause", func(w http.ResponseWriter, r *http.Request) {
		if err := b.NativeAudio.pause(); err != nil {
			failure(w, 409, err)
			return
		}
		jsonOut(w, b.NativeAudio.snapshot())
	})
	mux.HandleFunc("POST /api/native-audio/resume", func(w http.ResponseWriter, r *http.Request) {
		if err := b.NativeAudio.resume(); err != nil {
			failure(w, 409, err)
			return
		}
		jsonOut(w, b.NativeAudio.snapshot())
	})
	mux.HandleFunc("POST /api/native-audio/seek", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Position float64 `json:"position"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("Posisi seek tidak valid"))
			return
		}
		if err := b.NativeAudio.seek(v.Position); err != nil {
			failure(w, 409, err)
			return
		}
		jsonOut(w, b.NativeAudio.snapshot())
	})
	mux.HandleFunc("POST /api/native-audio/volume", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Volume float64 `json:"volume"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("Volume tidak valid"))
			return
		}
		if err := b.NativeAudio.setVolume(v.Volume); err != nil {
			failure(w, 400, err)
			return
		}
		jsonOut(w, b.NativeAudio.snapshot())
	})
	mux.HandleFunc("GET /api/native-audio/status", func(w http.ResponseWriter, r *http.Request) {
		jsonOut(w, b.NativeAudio.snapshot())
	})
	mux.HandleFunc("GET /api/audio/", b.Resolver.ServeAudio)
	mux.HandleFunc("HEAD /api/audio/", b.Resolver.ServeAudio)
	mux.HandleFunc("POST /api/lastfm/configure", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Key    string `json:"key"`
			Secret string `json:"secret"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("Kredensial tidak valid"))
			return
		}
		if e := b.LastFM.Configure(v.Key, v.Secret); e != nil {
			failure(w, 400, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/lastfm/start", func(w http.ResponseWriter, r *http.Request) {
		u, e := b.LastFM.Begin(r.Context())
		if e == nil {
			e = openURL(u)
		}
		if e != nil {
			failure(w, 400, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/lastfm/complete", func(w http.ResponseWriter, r *http.Request) {
		if e := b.LastFM.Complete(r.Context()); e != nil {
			failure(w, 400, e)
			return
		}
		jsonOut(w, b.LastFM.Status())
	})
	mux.HandleFunc("POST /api/lastfm/pause", func(w http.ResponseWriter, r *http.Request) {
		var v struct {
			Paused bool `json:"paused"`
		}
		if decode(r, &v) != nil {
			failure(w, 400, errors.New("Status tidak valid"))
			return
		}
		if e := b.LastFM.Pause(v.Paused); e != nil {
			failure(w, 500, e)
			return
		}
		b.mu.Lock()
		if b.play != nil {
			b.play.Excluded = true
		}
		b.mu.Unlock()
		jsonOut(w, b.LastFM.Status())
	})
	mux.HandleFunc("POST /api/lastfm/disconnect", func(w http.ResponseWriter, r *http.Request) {
		if e := b.LastFM.Disconnect(); e != nil {
			failure(w, 500, e)
			return
		}
		jsonOut(w, b.LastFM.Status())
	})
	mux.HandleFunc("POST /api/playback/prepare", func(w http.ResponseWriter, r *http.Request) {
		var item model.Item
		if decode(r, &item) != nil || !validVideo(item.ID) || item.Kind != "song" {
			failure(w, 400, errors.New("Lagu tidak valid"))
			return
		}
		item = model.NormalizeItem(item)
		originalID := item.ID
		if b.featureSnapshot().MusicOnly && music.IsMusicVideo(item.MusicVideoType) {
			ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
			defer cancel()
			item = resolveAudioCounterpart(ctx, b.Music, item)
		}
		jsonOut(w, map[string]any{"item": item, "matched": item.ID != originalID})
	})
	mux.HandleFunc("POST /api/playback/start", b.startPlayback)
	mux.HandleFunc("POST /api/playback/tick", b.tickPlayback)
	mux.HandleFunc("POST /api/quit", func(w http.ResponseWriter, r *http.Request) {
		b.NativeAudio.stop()
		jsonOut(w, map[string]bool{"ok": true})
		if b.Quit != nil {
			go b.Quit()
		}
	})
	if assets != nil {
		mux.Handle("/", assets)
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		if strings.HasPrefix(r.URL.Path, "/api/") && !strings.HasPrefix(r.URL.Path, "/api/audio/") {
			if r.Method == http.MethodGet && isImageProxyPath(r.URL.Path) {
				if !allowSameOriginImageRequest(r) {
					failure(w, 403, errors.New("Permintaan aplikasi diperlukan"))
					return
				}
			} else {
				if r.Header.Get("X-YTM-Client") != "desktop" {
					failure(w, 403, errors.New("Permintaan aplikasi diperlukan"))
					return
				}
				if o := r.Header.Get("Origin"); o != "" && !allowedLocalOrigin(o, r.Host) {
					failure(w, 403, errors.New("Origin tidak diizinkan"))
					return
				}
			}
		}
		mux.ServeHTTP(w, r)
	})
}

func preserveOmittedFeatures(v *Features, previous Features, raw map[string]json.RawMessage) {
	if _, ok := raw["coverTint"]; !ok {
		if previous.CoverTint != nil {
			v.CoverTint = boolPtr(*previous.CoverTint)
		} else {
			v.CoverTint = boolPtr(true)
		}
	}
	if _, ok := raw["scrobbleMinTrackSeconds"]; !ok {
		v.ScrobbleMinTrackSeconds = previous.ScrobbleMinTrackSeconds
	}
	if _, ok := raw["scrobbleMinListenedSeconds"]; !ok {
		v.ScrobbleMinListenedSeconds = previous.ScrobbleMinListenedSeconds
	}
	if _, ok := raw["scrobbleMinPercent"]; !ok {
		v.ScrobbleMinPercent = previous.ScrobbleMinPercent
	}
	if _, ok := raw["scrobblePrimaryArtist"]; !ok {
		v.ScrobblePrimaryArtist = previous.ScrobblePrimaryArtist
	}
	if _, ok := raw["listenBrainzEnabled"]; !ok {
		v.ListenBrainzEnabled = previous.ListenBrainzEnabled
	}
	if _, ok := raw["discordEnabled"]; !ok {
		v.DiscordEnabled = previous.DiscordEnabled
	}
	if _, ok := raw["discordClientId"]; !ok {
		v.DiscordClientID = previous.DiscordClientID
	}
	if _, ok := raw["discordActivity"]; !ok {
		v.DiscordActivity = previous.DiscordActivity
	}
	if _, ok := raw["discordShowButtons"]; !ok {
		v.DiscordShowButtons = previous.DiscordShowButtons
	}
	if _, ok := raw["lyricsProviders"]; !ok {
		v.LyricsProviders = previous.LyricsProviders
	}
	if _, ok := raw["lyricsDisabled"]; !ok {
		v.LyricsDisabled = previous.LyricsDisabled
	}
	if _, ok := raw["lyricsPreferWords"]; !ok {
		v.LyricsPreferWords = previous.LyricsPreferWords
	}
	if _, ok := raw["lyricsBlurInactive"]; !ok {
		v.LyricsBlurInactive = previous.LyricsBlurInactive
	}
	if _, ok := raw["lyricsRomanizeEnabled"]; !ok {
		v.LyricsRomanizeEnabled = previous.LyricsRomanizeEnabled
	}
	if _, ok := raw["lyricsTranslationEnabled"]; !ok {
		v.LyricsTranslationEnabled = previous.LyricsTranslationEnabled
	}
	if _, ok := raw["lyricsOffsetSeconds"]; !ok {
		v.LyricsOffsetSeconds = previous.LyricsOffsetSeconds
	}
	if _, ok := raw["lyricsTranslationUrl"]; !ok {
		v.LyricsTranslationURL = previous.LyricsTranslationURL
	}
	if _, ok := raw["lyricsTranslationTarget"]; !ok {
		v.LyricsTranslationTarget = previous.LyricsTranslationTarget
	}
	if _, ok := raw["lyricsRomanizationUrl"]; !ok {
		v.LyricsRomanizationURL = previous.LyricsRomanizationURL
	}
	if _, ok := raw["lyricsRomanizationLanguage"]; !ok {
		v.LyricsRomanizationLanguage = previous.LyricsRomanizationLanguage
	}
	if _, ok := raw["artworkProviders"]; !ok {
		v.ArtworkProviders = previous.ArtworkProviders
	}
	if _, ok := raw["artworkDisabled"]; !ok {
		v.ArtworkDisabled = previous.ArtworkDisabled
	}
	if _, ok := raw["appleMusicStorefront"]; !ok {
		v.AppleMusicStorefront = previous.AppleMusicStorefront
	}
	if _, ok := raw["genreEnabled"]; !ok {
		v.GenreEnabled = previous.GenreEnabled
	}
}
func validVideo(id string) bool { return regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`).MatchString(id) }
func (b *Backend) completeGoogle(w http.ResponseWriter, r *http.Request) {
	b.authMu.Lock()
	defer b.authMu.Unlock()
	s, e := b.Browser.Capture(r.Context())
	if e != nil {
		failure(w, 400, e)
		return
	}
	previousAccount := b.Music.Session()
	probe := music.New()
	probe.SetSession(s)
	raw, e := probe.Request(r.Context(), "account/account_menu", map[string]any{})
	if e != nil {
		failure(w, 401, e)
		return
	}
	s.Name = music.ParseAccount(raw)
	s.Account = music.ParseAccountIdentity(raw)
	sameAccount := previousAccount.Account != "" && previousAccount.Account == s.Account
	if s.Name == "" {
		failure(w, 401, errors.New("Akun belum terverifikasi. Pastikan login Google selesai di browser"))
		return
	}
	if e = b.Store.SaveSecret("google", s); e != nil {
		failure(w, 500, errors.New("Sesi gagal disimpan secara aman"))
		return
	}
	b.Music.SetSession(s)
	b.History.Reset()
	b.mu.Lock()
	b.play = nil
	b.mu.Unlock()
	state, e := b.Store.State()
	if e != nil {
		failure(w, 500, e)
		return
	}
	if !sameAccount {
		state.Queue = []model.Item{}
		state.Index = -1
		state.Position = 0
	}
	if e = b.Store.Write("state.json", state); e != nil {
		failure(w, 500, e)
		return
	}
	cleanupError := ""
	if e = b.Browser.Close(); e != nil {
		cleanupError = e.Error()
	}
	jsonOut(w, map[string]any{"connected": true, "name": s.Name, "cleanupWarning": cleanupError, "queueRetained": sameAccount})
}
func (b *Backend) startPlayback(w http.ResponseWriter, r *http.Request) {
	var t model.Item
	if decode(r, &t) != nil || !validVideo(t.ID) || t.Kind != "song" {
		failure(w, 400, errors.New("Lagu tidak valid"))
		return
	}
	t = model.NormalizeItem(t)
	var raw [16]byte
	if _, e := rand.Read(raw[:]); e != nil {
		failure(w, 500, e)
		return
	}
	id := hex.EncodeToString(raw[:])
	status := b.LastFM.Status()
	b.mu.Lock()
	previous := b.play
	b.play = &playSession{ID: id, Track: t, Timestamp: time.Now().Unix(), Last: time.Now(), Playing: true, Excluded: !status.Connected || status.Paused}
	b.play.LastFMClock = scrobble.NewListeningClock(b.LastFM.ListeningState())
	b.play.ListenBrainzClock = scrobble.NewListeningClock(b.listenBrainzStateLocked())
	b.mu.Unlock()
	if previous != nil {
		b.History.End(previous.ID)
	}
	b.History.Start(id, t.ID)
	go b.LastFM.NowPlaying(context.Background(), primaryArtist(t, b.featureSnapshot().ScrobblePrimaryArtist))
	f := b.featureSnapshot()
	if f.ListenBrainzEnabled {
		go b.listenBrainzPlayingNow(context.Background(), t)
	}
	b.updateDiscord(context.Background(), f, &playSession{Track: t, Position: 0, Playing: true})
	jsonOut(w, map[string]string{"id": id})
}

func resolveAudioCounterpart(ctx context.Context, c *music.Client, original model.Item) model.Item {
	candidate, found, err := music.SearchAudioCounterpart(ctx, original, func(ctx context.Context, query string) ([]model.Item, error) {
		raw, e := c.Request(ctx, "search", map[string]any{"query": query, "params": music.SearchParams("song")})
		if e != nil {
			return nil, e
		}
		page := music.ParsePage(raw, "audio matches", false)
		return page.Items, nil
	})
	if err != nil || !found {
		return original
	}
	return candidate
}
func (b *Backend) tickPlayback(w http.ResponseWriter, r *http.Request) {
	var v struct {
		ID       string  `json:"id"`
		Position float64 `json:"position"`
		Playing  bool    `json:"playing"`
	}
	if decode(r, &v) != nil || v.Position < 0 {
		failure(w, 400, errors.New("Playback tidak valid"))
		return
	}
	b.mu.Lock()
	f := b.Features
	p := b.play
	if p == nil || p.ID != v.ID {
		b.mu.Unlock()
		jsonOut(w, map[string]bool{"ok": false})
		return
	}
	now := time.Now()
	delta := ListenedDelta(now.Sub(p.Last).Seconds(), v.Position-p.Position, p.Playing)
	p.Listened += delta
	lastFMState := b.LastFM.ListeningState()
	lbState := b.listenBrainzStateLocked()
	p.LastFMClock.Add(delta, lastFMState)
	p.ListenBrainzClock.Add(delta, lbState)
	p.Last = now
	prevPlaying := p.Playing
	p.Position = v.Position
	p.Playing = v.Playing
	eligibility := scrobble.Policy{MinTrackSeconds: f.ScrobbleMinTrackSeconds, MinListenedSeconds: float64(f.ScrobbleMinListenedSeconds), MinPercent: float64(f.ScrobbleMinPercent)}
	if !p.Submitted && !p.Excluded && lastFMState.Active && scrobble.EligibleWithPolicy(p.Track.Duration, p.LastFMClock.Seconds, eligibility) {
		accepted, e := b.LastFM.EnqueueForState(p.ID, primaryArtist(p.Track, f.ScrobblePrimaryArtist), p.Timestamp, &lastFMState)
		if e != nil {
			b.mu.Unlock()
			failure(w, 500, e)
			return
		}
		p.Submitted = accepted
		if accepted {
			go b.LastFM.Flush(context.Background())
		}
	}
	if lbState.Active && !p.LBSubmitted && scrobble.EligibleWithPolicy(p.Track.Duration, p.ListenBrainzClock.Seconds, eligibility) {
		accepted, e := b.ListenBrainz.QueueListenForState(p.ID, primaryArtist(p.Track, f.ScrobblePrimaryArtist), p.Timestamp, &lbState)
		if e != nil {
			b.mu.Unlock()
			failure(w, 500, e)
			return
		}
		p.LBSubmitted = accepted
		if accepted {
			go b.flushListenBrainz(context.Background())
		}
	}
	if prevPlaying != v.Playing {
		cp := *p
		go b.updateDiscord(context.Background(), f, &cp)
	}
	session := *p
	b.mu.Unlock()
	b.History.Tick(v.ID, v.Position, delta, v.Playing)
	if delta > 0 {
		b.historyMu.RLock()
		if e := b.LocalHistory.Record(store.ListeningEvent{SessionID: session.ID, TrackID: session.Track.ID, Title: session.Track.Title, Artist: session.Track.Artist, Album: session.Track.Album, StartedAt: time.Unix(session.Timestamp, 0).UTC(), DurationSeconds: int64(session.Listened)}); e != nil {
			b.historyMu.RUnlock()
			failure(w, 500, e)
			return
		}
		b.historyMu.RUnlock()
	}
	jsonOut(w, map[string]bool{"ok": true})
}
func ListenedDelta(elapsed, advanced float64, playing bool) float64 {
	if !playing || elapsed <= 0 || elapsed > 12 || advanced <= 0 || advanced > elapsed+1.5 {
		return 0
	}
	if advanced < elapsed {
		return advanced
	}
	return elapsed
}

func (b *Backend) String() string { return fmt.Sprintf("ytmd (%s)", b.Store.Dir) }
