package music

import (
	"context"
	"errors"
	"net"
	"net/http"
	"time"
)

// Windows Wails asset responses are buffered until completion. Serve media on
// an ephemeral loopback socket so the browser can consume each flushed chunk.
// Only opaque, short-lived media tickets are exposed here, never account APIs.
func (r *Resolver) StartAudioServer(ctx context.Context) error {
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return errors.New("Server audio lokal tidak dapat dimulai")
	}
	host := listener.Addr().String()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/audio/", r.ServeAudio)
	mux.HandleFunc("HEAD /api/audio/", r.ServeAudio)
	server := &http.Server{ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 30 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.Host != host {
			http.Error(w, "Host tidak diizinkan", 403)
			return
		}
		// MediaSource fetches the same opaque media ticket used by <audio>.
		// Grant read access only to our desktop/QA origins, never credentials.
		if origin := req.Header.Get("Origin"); origin != "" {
			switch origin {
			case "http://wails.localhost", "https://wails.localhost", "wails://wails.localhost", "http://127.0.0.1:5173", "http://127.0.0.1:34115":
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Vary", "Origin")
			default:
				http.Error(w, "Origin tidak diizinkan", 403)
				return
			}
		}
		mux.ServeHTTP(w, req)
	})}
	r.mu.Lock()
	r.audioBase = "http://" + host
	r.mu.Unlock()
	go func() { <-ctx.Done(); _ = server.Close() }()
	go func() { _ = server.Serve(listener) }()
	return nil
}
