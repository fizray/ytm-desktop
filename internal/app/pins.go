package app

import (
	"errors"
	"net/http"
	"strings"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/music"
)

type listenAgainPinsResponse struct {
	Known        bool         `json:"known"`
	Items        []model.Item `json:"items"`
	Continuation string       `json:"continuation,omitempty"`
}

func (b *Backend) registerListenAgainPins(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/listen-again/pins", func(w http.ResponseWriter, r *http.Request) {
		session := b.Music.Session()
		if session.Cookies == "" || b.Music.Expired() {
			failure(w, 401, errors.New("Masuk Google untuk melihat lagu yang disematkan"))
			return
		}
		continuation := strings.TrimSpace(r.URL.Query().Get("continuation"))
		if len(continuation) > 30000 {
			failure(w, 400, errors.New("Continuation tidak valid"))
			return
		}
		request := map[string]any{"browseId": "FEmusic_home"}
		if continuation != "" {
			request = map[string]any{"continuation": continuation}
		}
		raw, err := b.Music.Request(r.Context(), "browse", request)
		if err != nil {
			failure(w, 502, err)
			return
		}
		items, known, next := music.ParseListenAgainPins(raw)
		jsonOut(w, listenAgainPinsResponse{Known: known, Items: items, Continuation: next})
	})
}
