package artwork

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"
	"ytmusic-desktop/internal/store"
)

const (
	spotifySecretName       = "spotify-canvas"
	spotifyTokenURL         = "https://open.spotify.com/get_access_token?reason=transport&productType=web_player"
	spotifyClientTokenURL   = "https://clienttoken.spotify.com/v1/clienttoken"
	spotifySearchURL        = "https://api.spotify.com/v1/search"
	spotifyPathfinderURL    = "https://api-partner.spotify.com/pathfinder/v2/query"
	spotifyCanvazURL        = "https://spclient.wg.spotify.com/canvaz-cache/v0/canvases"
	spotifyKnownCanvasHash  = "575138ab27cd5c1b3e54da54d0a7cc8d85485402de26340c2145f0f6bb5e7a9f"
	spotifyAppUserAgent     = "Spotify/9.0.34.593 iOS/18.4 (iPhone15,3)"
	spotifyBodyLimit        = 4 << 20
	spotifyDefaultTokenTTL  = time.Hour
	spotifyTokenRefreshSkew = 30 * time.Second
)

var (
	spotifyVideoURLRe  = regexp.MustCompile(`(?i)\.mp4(?:[?#]|$)`)
	spotifyCnvsFallbackRe = regexp.MustCompile(`https://[^"'\s\x00-\x1F]+\.cnvs\.mp4`)
)

type secretVault interface {
	SaveSecret(name string, v any) error
	LoadSecret(name string, v any) error
	DeleteSecret(name string) error
}

// SpotifySession holds the listener's optional Spotify credentials stored via
// the encrypted secret vault (spotify-canvas.dpapi on Windows).
type SpotifySession struct {
	SpDC        string `json:"spDc,omitempty"`
	AccessToken string `json:"accessToken,omitempty"`
}

// SpotifyStatus reports non-secret connection state to the frontend.
type SpotifyStatus struct {
	Connected bool   `json:"connected"`
	LastError string `json:"lastError"`
}

// SpotifyCanvas is an optional motion artwork provider backed by the listener's
// own Spotify session cookie (`sp_dc`) or bearer token. It is a no-op returning
// ErrNotConfigured until connected.
type SpotifyCanvas struct {
	mu             sync.Mutex
	store          secretVault
	HTTP           *http.Client
	TokenURL       string
	ClientTokenURL string
	SearchURL      string
	PathfinderURL  string
	CanvazURL      string
	AllowLocalHTTP bool // loopback-only test fixture support

	session            SpotifySession
	cachedAccessToken  string
	accessTokenExpires time.Time
	cachedClientID     string
	cachedClientToken  string
	clientTokenExpires time.Time
	lastError          string
}

func NewSpotifyCanvas(s *store.Store) *SpotifyCanvas {
	var vault secretVault
	if s != nil {
		vault = s
	}
	return newSpotifyCanvasWithVault(vault)
}

func newSpotifyCanvasWithVault(vault secretVault) *SpotifyCanvas {
	p := &SpotifyCanvas{
		store:          vault,
		HTTP:           &http.Client{Timeout: 8 * time.Second},
		TokenURL:       spotifyTokenURL,
		ClientTokenURL: spotifyClientTokenURL,
		SearchURL:      spotifySearchURL,
		PathfinderURL:  spotifyPathfinderURL,
		CanvazURL:      spotifyCanvazURL,
	}
	if vault != nil {
		var saved SpotifySession
		if err := vault.LoadSecret(spotifySecretName, &saved); err == nil {
			if saved.SpDC != "" || saved.AccessToken != "" {
				p.session = saved
			}
		}
	}
	return p
}

func (p *SpotifyCanvas) ID() string { return "spotify" }

func (p *SpotifyCanvas) Connected() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.session.SpDC != "" || p.session.AccessToken != ""
}

func (p *SpotifyCanvas) Status() SpotifyStatus {
	p.mu.Lock()
	defer p.mu.Unlock()
	return SpotifyStatus{
		Connected: p.session.SpDC != "" || p.session.AccessToken != "",
		LastError: p.lastError,
	}
}

// ConfigureSession validates and persists a user-supplied Spotify session
// (`sp_dc` cookie or bearer access token). It never echoes secrets in errors.
func (p *SpotifyCanvas) ConfigureSession(spDC, cookie, accessToken string) error {
	spDC = normalizeSpDC(spDC, cookie)
	accessToken = normalizeBearerToken(accessToken)
	if spDC == "" && accessToken == "" {
		return errors.New("Spotify session cookie or access token is required")
	}
	if spDC != "" {
		if err := validateSpotifyCredential(spDC, "sp_dc cookie"); err != nil {
			return err
		}
	}
	if accessToken != "" {
		if err := validateSpotifyCredential(accessToken, "access token"); err != nil {
			return err
		}
	}
	next := SpotifySession{SpDC: spDC, AccessToken: accessToken}
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.store != nil {
		if err := p.store.SaveSecret(spotifySecretName, next); err != nil {
			return err
		}
	}
	p.session = next
	p.cachedAccessToken = ""
	p.accessTokenExpires = time.Time{}
	p.cachedClientID = ""
	p.cachedClientToken = ""
	p.clientTokenExpires = time.Time{}
	p.lastError = ""
	return nil
}

// Disconnect wipes the stored Spotify secret and clears all cached tokens.
func (p *SpotifyCanvas) Disconnect() error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.store != nil {
		if err := p.store.DeleteSecret(spotifySecretName); err != nil {
			return err
		}
	}
	p.session = SpotifySession{}
	p.cachedAccessToken = ""
	p.accessTokenExpires = time.Time{}
	p.cachedClientID = ""
	p.cachedClientToken = ""
	p.clientTokenExpires = time.Time{}
	p.lastError = ""
	return nil
}

func (p *SpotifyCanvas) Lookup(ctx context.Context, q Query) (Result, error) {
	if !p.Connected() {
		return Result{}, ErrNotConfigured
	}
	if q.ArtistOnly {
		return Result{}, errors.New("spotify canvas does not support artist-only lookup")
	}
	title := strings.TrimSpace(q.Title)
	artist := strings.TrimSpace(q.Artist)
	album := strings.TrimSpace(q.Album)
	if title == "" || artist == "" {
		return Result{}, errors.New("spotify canvas requires title and artist")
	}
	token, err := p.accessToken(ctx)
	if err != nil {
		return Result{}, err
	}
	trackURI, err := p.searchTrack(ctx, title, artist, album, token)
	if err != nil {
		return Result{}, err
	}
	canvasURL, err := p.fetchCanvasURL(ctx, trackURI, token)
	if err != nil {
		return Result{}, err
	}
	p.setLastError("")
	return Result{Provider: p.ID(), MotionURL: canvasURL, MotionStatus: "available", Status: "ok"}, nil
}

func (p *SpotifyCanvas) accessToken(ctx context.Context) (string, error) {
	p.mu.Lock()
	session := p.session
	if session.AccessToken != "" {
		p.mu.Unlock()
		return session.AccessToken, nil
	}
	if p.cachedAccessToken != "" && time.Now().Before(p.accessTokenExpires.Add(-spotifyTokenRefreshSkew)) {
		tok := p.cachedAccessToken
		p.mu.Unlock()
		return tok, nil
	}
	tokenURL := strings.TrimSpace(p.TokenURL)
	if tokenURL == "" {
		tokenURL = spotifyTokenURL
	}
	p.mu.Unlock()

	if session.SpDC == "" {
		return "", ErrNotConfigured
	}
	if err := validateProviderURL(tokenURL, p.AllowLocalHTTP); err != nil {
		return "", fmt.Errorf("spotify token URL: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, tokenURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Cookie", "sp_dc="+session.SpDC)
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", canvasUserAgent)

	resp, err := p.client().Do(req)
	if err != nil {
		p.setLastError("Spotify token request failed")
		return "", errors.New("spotify token request failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		p.invalidateToken("Spotify session expired or invalid")
		return "", errors.New("Spotify session expired or invalid")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		msg := fmt.Sprintf("Spotify token exchange failed (HTTP %d)", resp.StatusCode)
		p.setLastError(msg)
		return "", errors.New(msg)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, spotifyBodyLimit+1))
	if err != nil || len(body) > spotifyBodyLimit {
		p.setLastError("Spotify token response invalid")
		return "", errors.New("spotify token response invalid")
	}
	var payload struct {
		AccessToken string `json:"accessToken"`
		ExpiresMs   int64  `json:"accessTokenExpirationTimestampMs"`
		IsAnonymous bool   `json:"isAnonymous"`
		ClientID    string `json:"clientId"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		p.setLastError("Spotify token response could not be decoded")
		return "", errors.New("spotify token response could not be decoded")
	}
	if payload.IsAnonymous || strings.TrimSpace(payload.AccessToken) == "" {
		p.invalidateToken("Spotify session expired or invalid")
		return "", errors.New("Spotify session expired or invalid")
	}
	expires := time.Now().Add(spotifyDefaultTokenTTL)
	if payload.ExpiresMs > 0 {
		if candidate := time.UnixMilli(payload.ExpiresMs); candidate.After(time.Now()) {
			expires = candidate
		}
	}
	p.mu.Lock()
	p.cachedAccessToken = payload.AccessToken
	p.accessTokenExpires = expires
	if strings.TrimSpace(payload.ClientID) != "" {
		p.cachedClientID = strings.TrimSpace(payload.ClientID)
	}
	p.mu.Unlock()
	return payload.AccessToken, nil
}

func (p *SpotifyCanvas) searchTrack(ctx context.Context, title, artist, album, token string) (string, error) {
	base := strings.TrimSpace(p.SearchURL)
	if base == "" {
		base = spotifySearchURL
	}
	if err := validateProviderURL(base, p.AllowLocalHTTP); err != nil {
		return "", fmt.Errorf("spotify search URL: %w", err)
	}
	u, err := url.Parse(base)
	if err != nil {
		return "", err
	}
	query := title + " " + artist
	if album != "" {
		query += " " + album
	}
	params := u.Query()
	params.Set("q", query)
	params.Set("type", "track")
	params.Set("limit", "10")
	u.RawQuery = params.Encode()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return "", err
	}
	p.applyAuthHeaders(req, token)

	resp, err := p.client().Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		p.invalidateToken("Spotify session expired or unauthorized")
		return "", errors.New("Spotify session expired or unauthorized")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("spotify search HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, spotifyBodyLimit+1))
	if err != nil || len(body) > spotifyBodyLimit {
		return "", errors.New("spotify search response invalid")
	}
	var payload struct {
		Tracks struct {
			Items []struct {
				ID      string `json:"id"`
				URI     string `json:"uri"`
				Name    string `json:"name"`
				Artists []struct {
					Name string `json:"name"`
				} `json:"artists"`
				Album struct {
					Name string `json:"name"`
				} `json:"album"`
			} `json:"items"`
		} `json:"tracks"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return "", fmt.Errorf("decode spotify track search: %w", err)
	}
	wantAlbum := normalizeCanvasText(album)
	var fallbackURI string
	for _, item := range payload.Tracks.Items {
		uri := strings.TrimSpace(item.URI)
		if uri == "" && strings.TrimSpace(item.ID) != "" {
			uri = "spotify:track:" + strings.TrimSpace(item.ID)
		}
		if uri == "" || strings.TrimSpace(item.Name) == "" {
			continue
		}
		artists := make([]string, 0, len(item.Artists))
		for _, a := range item.Artists {
			if strings.TrimSpace(a.Name) != "" {
				artists = append(artists, a.Name)
			}
		}
		if !matchCanvasTrackAndArtists(item.Name, artists, title, artist) {
			continue
		}
		if wantAlbum != "" && normalizeCanvasText(item.Album.Name) == wantAlbum {
			return uri, nil
		}
		if fallbackURI == "" {
			fallbackURI = uri
		}
	}
	if fallbackURI != "" {
		return fallbackURI, nil
	}
	return "", errors.New("spotify matching track not found")
}

func (p *SpotifyCanvas) fetchCanvasURL(ctx context.Context, trackURI, token string) (string, error) {
	urlFromPathfinder, authErr, err := p.fetchCanvasViaPathfinder(ctx, trackURI, token)
	if authErr != nil {
		return "", authErr
	}
	if err == nil && urlFromPathfinder != "" {
		return urlFromPathfinder, nil
	}
	urlFromCanvaz, authErr, err := p.fetchCanvasViaCanvaz(ctx, trackURI, token)
	if authErr != nil {
		return "", authErr
	}
	if err == nil && urlFromCanvaz != "" {
		return urlFromCanvaz, nil
	}
	return "", errors.New("spotify canvas clip not available for track")
}

func (p *SpotifyCanvas) fetchCanvasViaPathfinder(ctx context.Context, trackURI, token string) (string, error, error) {
	endpoint := strings.TrimSpace(p.PathfinderURL)
	if endpoint == "" {
		endpoint = spotifyPathfinderURL
	}
	if err := validateProviderURL(endpoint, p.AllowLocalHTTP); err != nil {
		return "", nil, err
	}
	reqPayload := map[string]any{
		"operationName": "canvas",
		"variables":     map[string]any{"trackUri": trackURI},
		"extensions": map[string]any{
			"persistedQuery": map[string]any{
				"version":    1,
				"sha256Hash": spotifyKnownCanvasHash,
			},
		},
	}
	rawBody, err := json.Marshal(reqPayload)
	if err != nil {
		return "", nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(rawBody))
	if err != nil {
		return "", nil, err
	}
	p.applyAuthHeaders(req, token)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("App-platform", "WebPlayer")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Accept-Language", "en")

	resp, err := p.client().Do(req)
	if err != nil {
		return "", nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		p.invalidateToken("Spotify session expired or unauthorized")
		return "", errors.New("Spotify session expired or unauthorized"), nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", nil, fmt.Errorf("spotify pathfinder HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, spotifyBodyLimit+1))
	if err != nil || len(body) > spotifyBodyLimit {
		return "", nil, errors.New("spotify pathfinder response invalid")
	}
	var parsed struct {
		Data struct {
			TrackUnion struct {
				Canvas struct {
					URL  string `json:"url"`
					Type string `json:"type"`
				} `json:"canvas"`
			} `json:"trackUnion"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", nil, err
	}
	candidate := strings.TrimSpace(parsed.Data.TrackUnion.Canvas.URL)
	if candidate == "" || !spotifyVideoURLRe.MatchString(candidate) {
		return "", nil, errors.New("pathfinder response had no mp4 canvas")
	}
	if err := p.validateCanvasURL(candidate); err != nil {
		return "", nil, err
	}
	return candidate, nil, nil
}

func (p *SpotifyCanvas) fetchCanvasViaCanvaz(ctx context.Context, trackURI, token string) (string, error, error) {
	endpoint := strings.TrimSpace(p.CanvazURL)
	if endpoint == "" {
		endpoint = spotifyCanvazURL
	}
	if err := validateProviderURL(endpoint, p.AllowLocalHTTP); err != nil {
		return "", nil, err
	}
	reqBytes := encodeSpotifyCanvasRequest(trackURI)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(reqBytes))
	if err != nil {
		return "", nil, err
	}
	p.applyAuthHeaders(req, token)
	req.Header.Set("Content-Type", "application/protobuf")
	req.Header.Set("Accept", "application/protobuf")
	req.Header.Set("Accept-Language", "en")
	req.Header.Set("User-Agent", spotifyAppUserAgent)

	resp, err := p.client().Do(req)
	if err != nil {
		return "", nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		p.invalidateToken("Spotify session expired or unauthorized")
		return "", errors.New("Spotify session expired or unauthorized"), nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", nil, fmt.Errorf("spotify canvaz HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, spotifyBodyLimit+1))
	if err != nil || len(body) > spotifyBodyLimit {
		return "", nil, errors.New("spotify canvaz response invalid")
	}
	hits := decodeSpotifyCanvasResponse(body)
	var firstValid string
	for _, hit := range hits {
		if p.validateCanvasURL(hit.URL) != nil {
			continue
		}
		if hit.TrackURI == trackURI {
			return hit.URL, nil, nil
		}
		if firstValid == "" {
			firstValid = hit.URL
		}
	}
	if firstValid != "" {
		return firstValid, nil, nil
	}
	if fallback := spotifyCnvsFallbackRe.FindString(string(body)); fallback != "" && p.validateCanvasURL(fallback) == nil {
		return fallback, nil, nil
	}
	return "", nil, errors.New("canvaz-cache had no canvas")
}

func (p *SpotifyCanvas) validateCanvasURL(raw string) error {
	if err := validateProviderURL(raw, p.AllowLocalHTTP); err != nil {
		return err
	}
	if !spotifyVideoURLRe.MatchString(raw) {
		return errors.New("canvas URL must point to an MP4 video")
	}
	return nil
}

func (p *SpotifyCanvas) applyAuthHeaders(req *http.Request, token string) {
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("User-Agent", canvasUserAgent)
	p.mu.Lock()
	clientTok := ""
	if p.cachedClientToken != "" && time.Now().Before(p.clientTokenExpires.Add(-spotifyTokenRefreshSkew)) {
		clientTok = p.cachedClientToken
	}
	p.mu.Unlock()
	if clientTok != "" {
		req.Header.Set("Client-Token", clientTok)
	}
}

func (p *SpotifyCanvas) setLastError(msg string) {
	p.mu.Lock()
	p.lastError = msg
	p.mu.Unlock()
}

func (p *SpotifyCanvas) invalidateToken(msg string) {
	p.mu.Lock()
	p.cachedAccessToken = ""
	p.accessTokenExpires = time.Time{}
	p.lastError = msg
	p.mu.Unlock()
}

func (p *SpotifyCanvas) client() *http.Client {
	return boundedProviderClient(p.HTTP, p.AllowLocalHTTP)
}

func normalizeSpDC(spDC, cookie string) string {
	raw := strings.TrimSpace(spDC)
	if raw == "" {
		raw = strings.TrimSpace(cookie)
	}
	if raw == "" {
		return ""
	}
	if strings.Contains(raw, "sp_dc=") {
		for _, part := range strings.Split(raw, ";") {
			part = strings.TrimSpace(part)
			if strings.HasPrefix(part, "sp_dc=") {
				return strings.TrimSpace(strings.TrimPrefix(part, "sp_dc="))
			}
		}
	}
	return raw
}

func normalizeBearerToken(token string) string {
	token = strings.TrimSpace(token)
	if len(token) > 7 && strings.EqualFold(token[:7], "Bearer ") {
		token = strings.TrimSpace(token[7:])
	}
	return token
}

func validateSpotifyCredential(value, label string) error {
	if len(value) < 8 || len(value) > 8192 {
		return fmt.Errorf("Spotify %s length invalid", label)
	}
	for _, r := range value {
		if unicode.IsControl(r) || unicode.IsSpace(r) || r == ';' {
			return fmt.Errorf("Spotify %s contains invalid characters", label)
		}
	}
	return nil
}

// ---- Minimal protobuf wire codec for canvaz-cache fallback ----

type spotifyCanvasHit struct {
	ID       string
	URL      string
	TrackURI string
}

// encodeSpotifyCanvasRequest encodes:
// CanvasRequest { repeated Track tracks = 1; }
// Track { string track_uri = 1; }
func encodeSpotifyCanvasRequest(trackURI string) []byte {
	var track bytes.Buffer
	appendProtoString(&track, 1, trackURI)
	var req bytes.Buffer
	appendProtoBytes(&req, 1, track.Bytes())
	return req.Bytes()
}

func appendProtoString(buf *bytes.Buffer, fieldNum uint64, s string) {
	appendProtoBytes(buf, fieldNum, []byte(s))
}

func appendProtoBytes(buf *bytes.Buffer, fieldNum uint64, b []byte) {
	var tmp [binary.MaxVarintLen64]byte
	n := binary.PutUvarint(tmp[:], (fieldNum<<3)|2)
	buf.Write(tmp[:n])
	n = binary.PutUvarint(tmp[:], uint64(len(b)))
	buf.Write(tmp[:n])
	buf.Write(b)
}

// decodeSpotifyCanvasResponse decodes:
// CanvasResponse { repeated Canvas canvases = 1; }
// Canvas { string id = 1; string canvas_url = 2; string track_uri = 5; }
func decodeSpotifyCanvasResponse(data []byte) []spotifyCanvasHit {
	var hits []spotifyCanvasHit
	for len(data) > 0 {
		tag, n := binary.Uvarint(data)
		if n <= 0 {
			break
		}
		data = data[n:]
		fieldNum := tag >> 3
		wireType := tag & 0x7
		if fieldNum == 1 && wireType == 2 {
			val, rest, ok := consumeProtoBytes(data)
			if !ok {
				break
			}
			data = rest
			if hit, ok := decodeSpotifyCanvasEntry(val); ok {
				hits = append(hits, hit)
			}
			continue
		}
		rest, ok := skipProtoField(data, wireType)
		if !ok {
			break
		}
		data = rest
	}
	return hits
}

func decodeSpotifyCanvasEntry(data []byte) (spotifyCanvasHit, bool) {
	var hit spotifyCanvasHit
	for len(data) > 0 {
		tag, n := binary.Uvarint(data)
		if n <= 0 {
			break
		}
		data = data[n:]
		fieldNum := tag >> 3
		wireType := tag & 0x7
		if wireType == 2 && (fieldNum == 1 || fieldNum == 2 || fieldNum == 5) {
			val, rest, ok := consumeProtoBytes(data)
			if !ok {
				break
			}
			data = rest
			switch fieldNum {
			case 1:
				hit.ID = string(val)
			case 2:
				hit.URL = string(val)
			case 5:
				hit.TrackURI = string(val)
			}
			continue
		}
		rest, ok := skipProtoField(data, wireType)
		if !ok {
			break
		}
		data = rest
	}
	return hit, hit.URL != ""
}

func consumeProtoBytes(data []byte) ([]byte, []byte, bool) {
	length, n := binary.Uvarint(data)
	if n <= 0 || length > uint64(len(data)-n) {
		return nil, nil, false
	}
	end := uint64(n) + length
	return data[n:end], data[end:], true
}

func skipProtoField(data []byte, wireType uint64) ([]byte, bool) {
	switch wireType {
	case 0: // varint
		_, n := binary.Uvarint(data)
		if n <= 0 {
			return nil, false
		}
		return data[n:], true
	case 1: // 64-bit
		if len(data) < 8 {
			return nil, false
		}
		return data[8:], true
	case 2: // length-delimited
		_, rest, ok := consumeProtoBytes(data)
		return rest, ok
	case 5: // 32-bit
		if len(data) < 4 {
			return nil, false
		}
		return data[4:], true
	default:
		return nil, false
	}
}
