package app

import (
	"errors"
	"net/http"
	"strings"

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
}
