package app

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode"

	"ytmusic-desktop/internal/music"
)

func (b *Backend) recordSearch(q string) {
	b.catalogMu.Lock()
	defer b.catalogMu.Unlock()
	for i, v := range b.searchHistory {
		if strings.EqualFold(v, q) {
			b.searchHistory = append(b.searchHistory[:i], b.searchHistory[i+1:]...)
			break
		}
	}
	b.searchHistory = append([]string{q}, b.searchHistory...)
	if len(b.searchHistory) > 50 {
		b.searchHistory = b.searchHistory[:50]
	}
	_ = b.Store.Write("search-history.json", b.searchHistory)
}

func (b *Backend) registerCatalog(mux *http.ServeMux) {
	_ = b.Store.Read("search-history.json", &b.searchHistory)
	if validateSearchHistory(b.searchHistory) != nil {
		b.searchHistory = []string{}
	}
	mux.HandleFunc("GET /api/search-history", func(w http.ResponseWriter, r *http.Request) {
		b.catalogMu.Lock()
		defer b.catalogMu.Unlock()
		jsonOut(w, b.searchHistory)
	})
	mux.HandleFunc("DELETE /api/search-history", func(w http.ResponseWriter, r *http.Request) {
		b.catalogMu.Lock()
		defer b.catalogMu.Unlock()
		b.searchHistory = []string{}
		if e := b.Store.Write("search-history.json", b.searchHistory); e != nil {
			failure(w, 500, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("GET /api/suggest", func(w http.ResponseWriter, r *http.Request) {
		q := strings.TrimSpace(r.URL.Query().Get("q"))
		if q == "" || len(q) > 300 {
			failure(w, 400, errors.New("Isi pencarian tidak valid"))
			return
		}
		raw, e := b.Music.Request(r.Context(), "music/get_search_suggestions", map[string]any{"input": q, "includeAuthors": true, "includePreviews": true})
		if e != nil {
			failure(w, 502, e)
			return
		}
		jsonOut(w, music.ParseSuggestions(raw))
	})
	auth := func(w http.ResponseWriter) bool {
		if b.Music.Session().Cookies == "" || b.Music.Expired() {
			failure(w, 401, errors.New("Masuk Google untuk mengubah library"))
			return false
		}
		return true
	}
	mux.HandleFunc("POST /api/playlist/create", func(w http.ResponseWriter, r *http.Request) {
		if !auth(w) {
			return
		}
		var v struct {
			Title       string `json:"title"`
			Description string `json:"description"`
			Privacy     string `json:"privacy"`
		}
		if decode(r, &v) != nil || v.Title == "" || len(v.Title) > 150 || strings.ContainsAny(v.Title, "<>") || len(v.Description) > 5000 {
			failure(w, 400, errors.New("Detail playlist tidak valid"))
			return
		}
		if v.Privacy == "" {
			v.Privacy = "PRIVATE"
		}
		if v.Privacy != "PRIVATE" && v.Privacy != "PUBLIC" && v.Privacy != "UNLISTED" {
			failure(w, 400, errors.New("Privasi playlist tidak valid"))
			return
		}
		raw, e := b.Music.Request(r.Context(), "playlist/create", map[string]any{"title": v.Title, "description": v.Description, "privacyStatus": v.Privacy})
		id, _ := raw["playlistId"].(string)
		if e != nil || id == "" {
			if e == nil {
				e = errors.New("Respons create tidak memiliki playlistId")
			}
			failure(w, 502, e)
			return
		}
		jsonOut(w, map[string]string{"playlistId": id})
	})
	mux.HandleFunc("PATCH /api/playlist", func(w http.ResponseWriter, r *http.Request) {
		if !auth(w) {
			return
		}
		var v struct {
			ID      string `json:"playlistId"`
			Title   string `json:"title"`
			Privacy string `json:"privacy"`
		}
		if decode(r, &v) != nil || !validPlaylistID(v.ID) || (v.Title == "" && v.Privacy == "") || len(v.Title) > 150 || strings.ContainsAny(v.Title, "<>") || v.Privacy != "" && v.Privacy != "PRIVATE" && v.Privacy != "PUBLIC" && v.Privacy != "UNLISTED" {
			failure(w, 400, errors.New("Edit playlist tidak valid"))
			return
		}
		actions := []any{}
		if v.Title != "" {
			actions = append(actions, map[string]any{"action": "ACTION_SET_PLAYLIST_NAME", "playlistName": v.Title})
		}
		if v.Privacy != "" {
			actions = append(actions, map[string]any{"action": "ACTION_SET_PLAYLIST_PRIVACY", "playlistPrivacy": v.Privacy})
		}
		raw, e := b.Music.Request(r.Context(), "browse/edit_playlist", map[string]any{"playlistId": strings.TrimPrefix(v.ID, "VL"), "actions": actions})
		if e != nil || raw["status"] != "STATUS_SUCCEEDED" {
			if e == nil {
				e = errors.New("Playlist edit was not confirmed")
			}
			failure(w, 502, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("DELETE /api/playlist", func(w http.ResponseWriter, r *http.Request) {
		if !auth(w) {
			return
		}
		id := r.URL.Query().Get("id")
		if !validPlaylistID(id) {
			failure(w, 400, errors.New("Playlist ID tidak valid"))
			return
		}
		raw, e := b.Music.Request(r.Context(), "playlist/delete", map[string]any{"playlistId": strings.TrimPrefix(id, "VL")})
		if e != nil || raw["status"] != "STATUS_SUCCEEDED" {
			if e == nil {
				e = errors.New("Playlist deletion was not confirmed")
			}
			failure(w, 502, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/playlist/reorder", func(w http.ResponseWriter, r *http.Request) {
		if !auth(w) {
			return
		}
		var v struct {
			ID         string  `json:"playlistId"`
			SetVideoID string  `json:"setVideoId"`
			Before     *string `json:"beforeSetVideoId"`
		}
		if decode(r, &v) != nil || !validPlaylistID(v.ID) || !validPlaylistOccurrence(v.SetVideoID) || v.Before == nil || *v.Before != "" && !validPlaylistOccurrence(*v.Before) || v.Before != nil && *v.Before == v.SetVideoID {
			failure(w, 400, errors.New("Urutan playlist tidak valid"))
			return
		}
		action := map[string]any{"action": "ACTION_MOVE_VIDEO_BEFORE", "setVideoId": v.SetVideoID}
		if *v.Before != "" {
			action["movedSetVideoIdSuccessor"] = *v.Before
		}
		raw, e := b.Music.Request(r.Context(), "browse/edit_playlist", map[string]any{"playlistId": strings.TrimPrefix(v.ID, "VL"), "actions": []any{action}})
		if e != nil || raw["status"] != "STATUS_SUCCEEDED" {
			if e == nil {
				e = errors.New("Playlist reorder was not confirmed")
			}
			failure(w, 502, e)
			return
		}
		jsonOut(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("POST /api/album/library", func(w http.ResponseWriter, r *http.Request) {
		if !auth(w) {
			return
		}
		var v struct {
			ID       string `json:"playlistId"`
			BrowseID string `json:"browseId"`
			Saved    *bool  `json:"saved"`
		}
		if decode(r, &v) != nil || v.Saved == nil || v.ID == "" && v.BrowseID == "" || v.ID != "" && (!validPlaylistID(v.ID) || strings.HasPrefix(strings.TrimPrefix(v.ID, "VL"), "MPRE")) || v.BrowseID != "" && (!strings.HasPrefix(v.BrowseID, "MPRE") || !validPlaylistID(v.BrowseID)) {
			failure(w, 400, errors.New("Album ID tidak valid"))
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		defer cancel()
		if v.BrowseID != "" {
			page, err := b.Music.Request(ctx, "browse", map[string]any{"browseId": v.BrowseID})
			if err != nil {
				failure(w, 502, err)
				return
			}
			id, _ := music.ParseAlbumLibraryPage(page)
			if id != "" {
				v.ID = id
			}
		}
		if !validPlaylistID(v.ID) || strings.HasPrefix(strings.TrimPrefix(v.ID, "VL"), "MPRE") {
			failure(w, 502, errors.New("Target playlist album belum tersedia"))
			return
		}
		endpoint := "like/removelike"
		if *v.Saved {
			endpoint = "like/like"
		}
		raw, e := b.Music.Request(ctx, endpoint, map[string]any{"target": map[string]any{"playlistId": strings.TrimPrefix(v.ID, "VL")}})
		if e != nil {
			failure(w, 502, e)
			return
		}
		if len(raw) == 0 {
			failure(w, 502, errors.New("Album library action was not confirmed"))
			return
		}
		result := map[string]any{"accepted": true, "confirmed": false}
		if v.BrowseID != "" {
			page, err := b.Music.Request(ctx, "browse", map[string]any{"browseId": v.BrowseID})
			if err == nil {
				id, saved := music.ParseAlbumLibraryPage(page)
				if saved != nil && strings.TrimPrefix(id, "VL") == strings.TrimPrefix(v.ID, "VL") && *saved == *v.Saved {
					result["confirmed"] = true
					result["saved"] = *saved
				}
			}
		}
		jsonOut(w, result)
	})
}

func validPlaylistID(id string) bool {
	id = strings.TrimPrefix(id, "VL")
	if id == "" || len(id) > 200 {
		return false
	}
	for _, c := range id {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '_' || c == '-') {
			return false
		}
	}
	return true
}

func validPlaylistOccurrence(value string) bool {
	return value != "" && len(value) <= 300 && strings.TrimSpace(value) == value && strings.IndexFunc(value, unicode.IsControl) < 0
}
