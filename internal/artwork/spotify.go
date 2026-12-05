package artwork

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"ytmusic-desktop/internal/store"
)

const (
	spotifySecretName            = "spotify-canvas"
	spotifyWebPlayerURL          = "https://open.spotify.com/"
	spotifyWebPlayerCDN          = "https://open.spotifycdn.com/cdn/build/web-player/"
	spotifyTokenURL              = "https://open.spotify.com/api/token"
	spotifyClientTokenURL        = "https://clienttoken.spotify.com/v1/clienttoken"
	spotifySearchURL             = "https://api.spotify.com/v1/search"
	spotifyPathfinderURL         = "https://api-partner.spotify.com/pathfinder/v2/query"
	spotifyCanvazURL             = "https://spclient.wg.spotify.com/canvaz-cache/v0/canvases"
	spotifyKnownCanvasHash       = "575138ab27cd5c1b3e54da54d0a7cc8d85485402de26340c2145f0f6bb5e7a9f"
	spotifyKnownSearchTracksHash = "b02683192a98dde7966b5e6655a79eeb62713eab703eda9902c932818dd52751"
	spotifyDefaultClientVersion  = "1.2.77.0"
	spotifyAppUserAgent          = "Spotify/9.0.34.593 iOS/18.4 (iPhone15,3)"
	spotifyBodyLimit             = 4 << 20
	spotifyBundleBodyLimit       = 16 << 20
	spotifyDefaultTokenTTL       = time.Hour
	spotifyTokenRefreshSkew      = 30 * time.Second
	spotifyWebPlayerFoundTTL     = 12 * time.Hour
	spotifyWebPlayerMissedTTL    = 30 * time.Minute
)

var (
	spotifyKnownTOTPSecret = spotifyTOTPSecret{
		Version: 12,
		Codes:   []int{107, 81, 49, 57, 67, 93, 87, 81, 69, 67, 40, 93, 48, 50, 46, 91, 94, 113, 41, 47},
	}

	spotifyVideoURLRe        = regexp.MustCompile(`(?i)\.mp4(?:[?#]|$)`)
	spotifyCnvsFallbackRe    = regexp.MustCompile(`https://[^"'\s\x00-\x1F]+\.cnvs\.mp4`)
	spotifyAppConfigRe       = regexp.MustCompile(`<script id="appServerConfig" type="text/plain">([^<]+)</script>`)
	spotifyWebBundleRe       = regexp.MustCompile(`https://open\.spotifycdn\.com/cdn/build/web-player/web-player\.[0-9a-f]+\.js`)
	spotifySearchChunkIDRe   = regexp.MustCompile(`(\d+):"xpui-routes-search"`)
	spotifySpTCookieRe       = regexp.MustCompile(`sp_t=([^;]+)`)
	spotifySecretSingleRe    = regexp.MustCompile(`\{secret:'((?:\\.|[^'\\])*)'\s*,\s*version:(\d+)\}`)
	spotifySecretDoubleRe    = regexp.MustCompile(`\{secret:"((?:\\.|[^"\\])*)"\s*,\s*version:(\d+)\}`)
	spotifyOperationDeclRe   = regexp.MustCompile(`["'](\w+)["']\s*,\s*["']query["']\s*,\s*["']([0-9a-f]{64})["']`)
	spotifyJSUnicodeBraceRe  = regexp.MustCompile(`\\u\{([0-9a-fA-F]+)\}`)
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
// When the stored cookie has expired or been rejected, Connected is false and
// Expired is true so the UI never displays a contradictory green "Connected"
// badge alongside an expired-session error.
type SpotifyStatus struct {
	Connected bool   `json:"connected"`
	Expired   bool   `json:"expired,omitempty"`
	LastError string `json:"lastError"`
}

type spotifyTOTPSecret struct {
	Version int
	Codes   []int
}

type spotifyWebPlayerState struct {
	ClientVersion    string
	DeviceID         string
	Secret           spotifyTOTPSecret
	CanvasHash       string
	SearchTracksHash string
	Complete         bool
	FetchedAt        time.Time
}

// SpotifyCanvas is an optional motion artwork provider backed by the listener's
// own Spotify session cookie (`sp_dc`) or bearer token. It ports BitChord's
// live web-player TOTP token minting, Client-Token negotiation, and Pathfinder
// v2 `searchTracks` + `canvas` GraphQL queries (with `canvaz-cache` fallback).
type SpotifyCanvas struct {
	mu             sync.Mutex
	store          secretVault
	HTTP           *http.Client
	WebPlayerURL   string
	WebPlayerCDN   string
	TokenURL       string
	ClientTokenURL string
	SearchURL      string
	PathfinderURL  string
	CanvazURL      string
	AllowLocalHTTP bool // loopback-only test fixture support

	session            SpotifySession
	sessionExpired     bool
	cachedAccessToken  string
	accessTokenExpires time.Time
	cachedClientID     string
	cachedClientToken  string
	clientTokenExpires time.Time
	webPlayer          *spotifyWebPlayerState
	deviceID           string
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
		HTTP:           &http.Client{Timeout: 10 * time.Second},
		WebPlayerURL:   spotifyWebPlayerURL,
		WebPlayerCDN:   spotifyWebPlayerCDN,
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

func (p *SpotifyCanvas) HasCredentials() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.session.SpDC != "" || p.session.AccessToken != ""
}

func (p *SpotifyCanvas) Connected() bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	hasCreds := p.session.SpDC != "" || p.session.AccessToken != ""
	return hasCreds && !p.sessionExpired
}

func (p *SpotifyCanvas) Status() SpotifyStatus {
	p.mu.Lock()
	defer p.mu.Unlock()
	hasCreds := p.session.SpDC != "" || p.session.AccessToken != ""
	return SpotifyStatus{
		Connected: hasCreds && !p.sessionExpired,
		Expired:   hasCreds && p.sessionExpired,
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
	p.sessionExpired = false
	p.cachedAccessToken = ""
	p.accessTokenExpires = time.Time{}
	p.cachedClientID = ""
	p.cachedClientToken = ""
	p.clientTokenExpires = time.Time{}
	p.lastError = ""
	return nil
}

// VerifySession validates the configured session by exchanging sp_dc for an
// active web-player access token. If verification fails due to an expired or
// invalid cookie, the stored credentials are marked expired so Status()
// accurately reports disconnected/expired rather than Connected.
func (p *SpotifyCanvas) VerifySession(ctx context.Context) error {
	if !p.HasCredentials() {
		return ErrNotConfigured
	}
	_, err := p.accessToken(ctx)
	return err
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
	p.sessionExpired = false
	p.cachedAccessToken = ""
	p.accessTokenExpires = time.Time{}
	p.cachedClientID = ""
	p.cachedClientToken = ""
	p.clientTokenExpires = time.Time{}
	p.lastError = ""
	return nil
}

func (p *SpotifyCanvas) Lookup(ctx context.Context, q Query) (Result, error) {
	if !p.HasCredentials() {
		return Result{}, ErrNotConfigured
	}
	if q.ArtistOnly {
		return Result{}, errors.New("spotify canvas does not support artist-only lookup")
	}
	title := cleanTrackTitle(q.Title)
	artist := strings.TrimSpace(q.Artist)
	album := strings.TrimSpace(q.Album)
	if title == "" || artist == "" {
		return Result{}, errors.New("spotify canvas requires title and artist")
	}
	token, err := p.accessToken(ctx)
	if err != nil {
		return Result{}, err
	}
	// Best-effort client token minting (required by Pathfinder and spclient to avoid 429).
	_ = p.ensureClientToken(ctx)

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
		p.sessionExpired = false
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

	for attempt := 0; attempt < 2; attempt++ {
		forceRefresh := attempt > 0
		wp := p.getWebPlayer(ctx, forceRefresh)
		code := spotifyTOTP(wp.Secret.Codes, time.Now().UnixMilli())

		u, err := url.Parse(tokenURL)
		if err != nil {
			return "", err
		}
		q := u.Query()
		q.Set("reason", "init")
		q.Set("productType", "web-player")
		q.Set("totp", code)
		q.Set("totpServer", code)
		q.Set("totpVer", strconv.Itoa(wp.Secret.Version))
		u.RawQuery = q.Encode()

		req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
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
		body, readErr := io.ReadAll(io.LimitReader(resp.Body, spotifyBodyLimit+1))
		_ = resp.Body.Close()

		var payload struct {
			AccessToken    string `json:"accessToken"`
			ExpiresMs      int64  `json:"accessTokenExpirationTimestampMs"`
			IsAnonymous    bool   `json:"isAnonymous"`
			ClientID       string `json:"clientId"`
			TOTPVerExpired string `json:"totpVerExpired"`
		}
		if readErr == nil && len(body) <= spotifyBodyLimit {
			_ = json.Unmarshal(body, &payload)
		}

		// Spotify's web player reads totpVerExpired to know the secret rotated.
		if payload.TOTPVerExpired != "" && !forceRefresh {
			continue
		}
		if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
			p.invalidateToken("Spotify session expired or invalid", true)
			return "", errors.New("Spotify session expired or invalid")
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			msg := fmt.Sprintf("Spotify token exchange failed (HTTP %d)", resp.StatusCode)
			p.setLastError(msg)
			return "", errors.New(msg)
		}
		if readErr != nil || len(body) > spotifyBodyLimit {
			p.setLastError("Spotify token response invalid")
			return "", errors.New("spotify token response invalid")
		}
		if payload.IsAnonymous || strings.TrimSpace(payload.AccessToken) == "" {
			p.invalidateToken("Spotify session expired or invalid", true)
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
		p.sessionExpired = false
		p.lastError = ""
		if strings.TrimSpace(payload.ClientID) != "" {
			p.cachedClientID = strings.TrimSpace(payload.ClientID)
		}
		p.mu.Unlock()
		return payload.AccessToken, nil
	}
	p.setLastError("Spotify token exchange failed")
	return "", errors.New("spotify token exchange failed")
}

// ensureClientToken mints Spotify's Client-Token header from
// clienttoken.spotify.com/v1/clienttoken using the scraped web player version
// and the clientId returned by /api/token (BitChord SpotifyToken.clientToken).
func (p *SpotifyCanvas) ensureClientToken(ctx context.Context) string {
	p.mu.Lock()
	if p.cachedClientToken != "" && time.Now().Before(p.clientTokenExpires.Add(-spotifyTokenRefreshSkew)) {
		tok := p.cachedClientToken
		p.mu.Unlock()
		return tok
	}
	clientID := p.cachedClientID
	endpoint := strings.TrimSpace(p.ClientTokenURL)
	p.mu.Unlock()

	if clientID == "" {
		return ""
	}
	if endpoint == "" {
		endpoint = spotifyClientTokenURL
	}
	if err := validateProviderURL(endpoint, p.AllowLocalHTTP); err != nil {
		return ""
	}
	// Avoid calling live clienttoken.spotify.com during local httptest runs
	// where TokenURL was pointed at loopback but ClientTokenURL was not.
	if p.AllowLocalHTTP && strings.Contains(endpoint, "clienttoken.spotify.com") && !strings.Contains(p.TokenURL, "open.spotify.com") {
		return ""
	}

	wp := p.getWebPlayer(ctx, false)
	deviceID := wp.DeviceID
	if deviceID == "" {
		deviceID = p.getDeviceID()
	}

	reqBody, err := json.Marshal(map[string]any{
		"client_data": map[string]any{
			"client_version": wp.ClientVersion,
			"client_id":      clientID,
			"js_sdk_data": map[string]any{
				"device_brand": "unknown",
				"device_model": "unknown",
				"os":           "windows",
				"os_version":   "unknown",
				"device_id":    deviceID,
				"device_type":  "computer",
			},
		},
	})
	if err != nil {
		return ""
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(reqBody))
	if err != nil {
		return ""
	}
	// Bare "application/json" deliberately: Spotify clienttoken 400s on charset suffix.
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", canvasUserAgent)

	resp, err := p.client().Do(req)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return ""
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, spotifyBodyLimit))
	if err != nil {
		return ""
	}
	var parsed struct {
		ResponseType string `json:"response_type"`
		GrantedToken struct {
			Token               string `json:"token"`
			ExpiresAfterSeconds int64  `json:"expires_after_seconds"`
		} `json:"granted_token"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return ""
	}
	if parsed.ResponseType != "RESPONSE_GRANTED_TOKEN_RESPONSE" || strings.TrimSpace(parsed.GrantedToken.Token) == "" {
		return ""
	}
	ttl := time.Duration(parsed.GrantedToken.ExpiresAfterSeconds) * time.Second
	if ttl <= 0 {
		ttl = spotifyDefaultTokenTTL
	}
	p.mu.Lock()
	p.cachedClientToken = parsed.GrantedToken.Token
	p.clientTokenExpires = time.Now().Add(ttl)
	p.mu.Unlock()
	return parsed.GrantedToken.Token
}

func (p *SpotifyCanvas) getDeviceID() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.deviceID != "" {
		return p.deviceID
	}
	var b [16]byte
	_, _ = rand.Read(b[:])
	p.deviceID = hex.EncodeToString(b[:])
	return p.deviceID
}

func (p *SpotifyCanvas) getWebPlayer(ctx context.Context, force bool) spotifyWebPlayerState {
	now := time.Now()
	p.mu.Lock()
	if !force && p.webPlayer != nil {
		ttl := spotifyWebPlayerMissedTTL
		if p.webPlayer.Complete {
			ttl = spotifyWebPlayerFoundTTL
		}
		if now.Sub(p.webPlayer.FetchedAt) < ttl {
			cp := *p.webPlayer
			p.mu.Unlock()
			return cp
		}
	}
	webURL := strings.TrimSpace(p.WebPlayerURL)
	tokenURL := strings.TrimSpace(p.TokenURL)
	allowLocal := p.AllowLocalHTTP
	p.mu.Unlock()

	fallback := spotifyWebPlayerState{
		ClientVersion:    spotifyDefaultClientVersion,
		DeviceID:         p.getDeviceID(),
		Secret:           spotifyKnownTOTPSecret,
		CanvasHash:       spotifyKnownCanvasHash,
		SearchTracksHash: spotifyKnownSearchTracksHash,
		FetchedAt:        now,
	}

	// Skip live open.spotify.com scraping in loopback unit tests unless
	// WebPlayerURL was explicitly pointed at the test server.
	if allowLocal && (webURL == "" || webURL == spotifyWebPlayerURL) && tokenURL != "" && tokenURL != spotifyTokenURL {
		p.mu.Lock()
		p.webPlayer = &fallback
		p.mu.Unlock()
		return fallback
	}
	if webURL == "" {
		webURL = spotifyWebPlayerURL
	}

	state := p.readWebPlayer(ctx, webURL, fallback)
	p.mu.Lock()
	p.webPlayer = &state
	p.mu.Unlock()
	return state
}

func (p *SpotifyCanvas) readWebPlayer(ctx context.Context, webURL string, fallback spotifyWebPlayerState) spotifyWebPlayerState {
	out := fallback
	out.FetchedAt = time.Now()
	if validateProviderURL(webURL, p.AllowLocalHTTP) != nil {
		return out
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, webURL, nil)
	if err != nil {
		return out
	}
	req.Header.Set("User-Agent", canvasUserAgent)
	resp, err := p.client().Do(req)
	if err != nil {
		return out
	}
	htmlBytes, readErr := io.ReadAll(io.LimitReader(resp.Body, spotifyBodyLimit))
	setCookies := resp.Header.Values("Set-Cookie")
	_ = resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 || readErr != nil {
		return out
	}
	html := string(htmlBytes)

	for _, sc := range setCookies {
		if m := spotifySpTCookieRe.FindStringSubmatch(sc); len(m) > 1 && m[1] != "" {
			out.DeviceID = m[1]
			break
		}
	}

	foundVersion := false
	if m := spotifyAppConfigRe.FindStringSubmatch(html); len(m) > 1 {
		if decoded, err := base64.StdEncoding.DecodeString(strings.TrimSpace(m[1])); err == nil {
			var cfg struct {
				ClientVersion string `json:"clientVersion"`
			}
			if json.Unmarshal(decoded, &cfg) == nil && strings.TrimSpace(cfg.ClientVersion) != "" {
				out.ClientVersion = strings.TrimSpace(cfg.ClientVersion)
				foundVersion = true
			}
		}
	}

	bundleURL := spotifyWebBundleRe.FindString(html)
	if bundleURL == "" && p.AllowLocalHTTP {
		// Allow test fixtures to link a local /web-player.abc123.js bundle.
		localRe := regexp.MustCompile(`https?://[^"'\s]+web-player\.[0-9a-f]+\.js`)
		bundleURL = localRe.FindString(html)
	}
	if bundleURL == "" {
		return out
	}

	bundle, err := p.fetchScript(ctx, bundleURL)
	if err != nil {
		return out
	}

	foundSecret := false
	if secrets := extractSpotifyTOTPSecrets(bundle); len(secrets) > 0 {
		out.Secret = secrets[0]
		foundSecret = true
	}

	foundCanvas := false
	if h := extractSpotifyQueryHash(bundle, "canvas"); h != "" {
		out.CanvasHash = h
		foundCanvas = true
	}

	foundSearch := false
	if h := extractSpotifyQueryHash(bundle, "searchTracks"); h != "" {
		out.SearchTracksHash = h
		foundSearch = true
	} else if chunk := p.fetchSearchChunk(ctx, bundle); chunk != "" {
		if h := extractSpotifyQueryHash(chunk, "searchTracks"); h != "" {
			out.SearchTracksHash = h
			foundSearch = true
		}
	}

	out.Complete = foundVersion && foundSecret && foundCanvas && foundSearch
	return out
}

func (p *SpotifyCanvas) fetchSearchChunk(ctx context.Context, bundle string) string {
	m := spotifySearchChunkIDRe.FindStringSubmatch(bundle)
	if len(m) < 2 {
		return ""
	}
	id := m[1]
	cdn := strings.TrimSpace(p.WebPlayerCDN)
	if cdn == "" {
		cdn = spotifyWebPlayerCDN
	}
	hashRe, err := regexp.Compile(`\b` + regexp.QuoteMeta(id) + `:"([0-9a-f]{8})"`)
	if err != nil {
		return ""
	}
	for _, match := range hashRe.FindAllStringSubmatch(bundle, 4) {
		if len(match) < 2 {
			continue
		}
		chunkURL := strings.TrimRight(cdn, "/") + "/xpui-routes-search." + match[1] + ".js"
		if body, err := p.fetchScript(ctx, chunkURL); err == nil && body != "" {
			return body
		}
	}
	return ""
}

func (p *SpotifyCanvas) fetchScript(ctx context.Context, rawURL string) (string, error) {
	if err := validateProviderURL(rawURL, p.AllowLocalHTTP); err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("User-Agent", canvasUserAgent)
	resp, err := p.client().Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, spotifyBundleBodyLimit+1))
	if err != nil || len(body) > spotifyBundleBodyLimit {
		return "", errors.New("script exceeds size limit")
	}
	return string(body), nil
}

func extractSpotifyTOTPSecrets(script string) []spotifyTOTPSecret {
	var out []spotifyTOTPSecret
	for _, re := range []*regexp.Regexp{spotifySecretSingleRe, spotifySecretDoubleRe} {
		for _, m := range re.FindAllStringSubmatch(script, -1) {
			if len(m) < 3 {
				continue
			}
			ver, err := strconv.Atoi(m[2])
			if err != nil || ver <= 0 {
				continue
			}
			decoded := unescapeJSString(m[1])
			codes := make([]int, 0, len(decoded))
			for _, r := range decoded {
				codes = append(codes, int(r))
			}
			if len(codes) == 0 {
				continue
			}
			out = append(out, spotifyTOTPSecret{Version: ver, Codes: codes})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].Version > out[j].Version
	})
	return out
}

func unescapeJSString(body string) string {
	// First expand \u{...} code point escapes.
	body = spotifyJSUnicodeBraceRe.ReplaceAllStringFunc(body, func(match string) string {
		sub := spotifyJSUnicodeBraceRe.FindStringSubmatch(match)
		if len(sub) < 2 {
			return match
		}
		cp, err := strconv.ParseInt(sub[1], 16, 32)
		if err != nil {
			return match
		}
		return string(rune(cp))
	})
	var b strings.Builder
	b.Grow(len(body))
	for i := 0; i < len(body); i++ {
		if body[i] != '\\' || i+1 >= len(body) {
			b.WriteByte(body[i])
			continue
		}
		i++
		switch body[i] {
		case 'n':
			b.WriteByte('\n')
		case 'r':
			b.WriteByte('\r')
		case 't':
			b.WriteByte('\t')
		case 'b':
			b.WriteByte('\b')
		case 'f':
			b.WriteByte('\f')
		case 'v':
			b.WriteByte('\v')
		case '0':
			b.WriteByte(0)
		case 'x':
			if i+2 < len(body) {
				if v, err := strconv.ParseUint(body[i+1:i+3], 16, 8); err == nil {
					b.WriteRune(rune(v))
					i += 2
					continue
				}
			}
			b.WriteByte('x')
		case 'u':
			if i+4 < len(body) {
				if v, err := strconv.ParseUint(body[i+1:i+5], 16, 16); err == nil {
					b.WriteRune(rune(v))
					i += 4
					continue
				}
			}
			b.WriteByte('u')
		default:
			b.WriteByte(body[i])
		}
	}
	return b.String()
}

func extractSpotifyQueryHash(script, operation string) string {
	for _, m := range spotifyOperationDeclRe.FindAllStringSubmatch(script, -1) {
		if len(m) >= 3 && m[1] == operation {
			return m[2]
		}
	}
	return ""
}

// spotifyTOTP computes Spotify web player's 6-digit SHA-1 TOTP code using the
// secret's character codes XORed with `(index % 33) + 9`, matching BitChord.
func spotifyTOTP(codes []int, epochMs int64) string {
	var key strings.Builder
	for i, code := range codes {
		key.WriteString(strconv.Itoa(code ^ ((i % 33) + 9)))
	}
	var counter [8]byte
	binary.BigEndian.PutUint64(counter[:], uint64(epochMs/1000/30))
	mac := hmac.New(sha1.New, []byte(key.String()))
	_, _ = mac.Write(counter[:])
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 0x0f
	bin := (uint32(sum[offset]&0x7f) << 24) |
		(uint32(sum[offset+1]) << 16) |
		(uint32(sum[offset+2]) << 8) |
		uint32(sum[offset+3])
	return fmt.Sprintf("%06d", bin%1_000_000)
}

func (p *SpotifyCanvas) searchTrack(ctx context.Context, title, artist, album, token string) (string, error) {
	// Pathfinder v2 searchTracks first (matches BitChord): api.spotify.com/v1/search
	// returns 429 for web-player tokens.
	uri, authErr, err := p.searchTrackViaPathfinder(ctx, title, artist, album, token, false)
	if authErr != nil {
		return "", authErr
	}
	if err == nil && uri != "" {
		return uri, nil
	}
	// Fallback to REST search (e.g. if client token or Pathfinder search fails).
	return p.searchTrackViaRest(ctx, title, artist, album, token)
}

func (p *SpotifyCanvas) searchTrackViaPathfinder(ctx context.Context, title, artist, album, token string, retried bool) (string, error, error) {
	endpoint := strings.TrimSpace(p.PathfinderURL)
	if endpoint == "" {
		endpoint = spotifyPathfinderURL
	}
	if err := validateProviderURL(endpoint, p.AllowLocalHTTP); err != nil {
		return "", nil, err
	}
	wp := p.getWebPlayer(ctx, retried)
	searchTerm := strings.TrimSpace(title + " " + artist)
	if album != "" {
		searchTerm = strings.TrimSpace(searchTerm + " " + album)
	}
	reqPayload := map[string]any{
		"operationName": "searchTracks",
		"variables": map[string]any{
			"searchTerm":          searchTerm,
			"offset":              0,
			"limit":               10,
			"numberOfTopResults":  5,
			"includeAudiobooks":   false,
			"includePreReleases":  false,
			"includeAuthors":      false,
		},
		"extensions": map[string]any{
			"persistedQuery": map[string]any{
				"version":    1,
				"sha256Hash": wp.SearchTracksHash,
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
	req.Header.Set("Content-Type", "application/json;charset=UTF-8")
	req.Header.Set("App-Platform", "WebPlayer")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Accept-Language", "en")

	resp, err := p.client().Do(req)
	if err != nil {
		return "", nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		p.invalidateToken("Spotify session expired or unauthorized", true)
		return "", errors.New("Spotify session expired or unauthorized"), nil
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, spotifyBodyLimit+1))
	if err != nil || len(body) > spotifyBodyLimit {
		return "", nil, errors.New("spotify pathfinder search response invalid")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", nil, fmt.Errorf("spotify pathfinder search HTTP %d", resp.StatusCode)
	}

	var parsed struct {
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
		Data struct {
			SearchV2 struct {
				TracksV2 struct {
					Items []struct {
						Item struct {
							Data struct {
								ID      string `json:"id"`
								URI     string `json:"uri"`
								Name    string `json:"name"`
								Artists struct {
									Items []struct {
										Profile struct {
											Name string `json:"name"`
										} `json:"profile"`
									} `json:"items"`
								} `json:"artists"`
								AlbumOfTrack struct {
									Name string `json:"name"`
								} `json:"albumOfTrack"`
							} `json:"data"`
						} `json:"item"`
					} `json:"items"`
				} `json:"tracksV2"`
			} `json:"searchV2"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", nil, err
	}
	for _, gqlErr := range parsed.Errors {
		if strings.Contains(strings.ToLower(gqlErr.Message), "persistedquerynotfound") && !retried {
			return p.searchTrackViaPathfinder(ctx, title, artist, album, token, true)
		}
	}

	wantAlbum := normalizeCanvasText(album)
	var fallbackURI string
	for _, entry := range parsed.Data.SearchV2.TracksV2.Items {
		item := entry.Item.Data
		uri := strings.TrimSpace(item.URI)
		if uri == "" && strings.TrimSpace(item.ID) != "" {
			uri = "spotify:track:" + strings.TrimSpace(item.ID)
		}
		if uri == "" || strings.TrimSpace(item.Name) == "" {
			continue
		}
		artists := make([]string, 0, len(item.Artists.Items))
		for _, a := range item.Artists.Items {
			if name := strings.TrimSpace(a.Profile.Name); name != "" {
				artists = append(artists, name)
			}
		}
		if !matchCanvasTrackAndArtists(item.Name, artists, title, artist) {
			continue
		}
		if wantAlbum != "" && normalizeCanvasText(item.AlbumOfTrack.Name) == wantAlbum {
			return uri, nil, nil
		}
		if fallbackURI == "" {
			fallbackURI = uri
		}
	}
	if fallbackURI != "" {
		return fallbackURI, nil, nil
	}
	return "", nil, errors.New("spotify pathfinder matching track not found")
}

func (p *SpotifyCanvas) searchTrackViaRest(ctx context.Context, title, artist, album, token string) (string, error) {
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
		p.invalidateToken("Spotify session expired or unauthorized", true)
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
	urlFromPathfinder, authErr, err := p.fetchCanvasViaPathfinder(ctx, trackURI, token, false)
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

func (p *SpotifyCanvas) fetchCanvasViaPathfinder(ctx context.Context, trackURI, token string, retried bool) (string, error, error) {
	endpoint := strings.TrimSpace(p.PathfinderURL)
	if endpoint == "" {
		endpoint = spotifyPathfinderURL
	}
	if err := validateProviderURL(endpoint, p.AllowLocalHTTP); err != nil {
		return "", nil, err
	}
	wp := p.getWebPlayer(ctx, retried)
	reqPayload := map[string]any{
		"operationName": "canvas",
		"variables":     map[string]any{"trackUri": trackURI},
		"extensions": map[string]any{
			"persistedQuery": map[string]any{
				"version":    1,
				"sha256Hash": wp.CanvasHash,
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
	req.Header.Set("Content-Type", "application/json;charset=UTF-8")
	req.Header.Set("App-Platform", "WebPlayer")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Accept-Language", "en")

	resp, err := p.client().Do(req)
	if err != nil {
		return "", nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		p.invalidateToken("Spotify session expired or unauthorized", true)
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
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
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
	for _, gqlErr := range parsed.Errors {
		if strings.Contains(strings.ToLower(gqlErr.Message), "persistedquerynotfound") && !retried {
			return p.fetchCanvasViaPathfinder(ctx, trackURI, token, true)
		}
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
		p.invalidateToken("Spotify session expired or unauthorized", true)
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

func (p *SpotifyCanvas) invalidateToken(msg string, expired bool) {
	p.mu.Lock()
	p.cachedAccessToken = ""
	p.accessTokenExpires = time.Time{}
	p.cachedClientToken = ""
	p.clientTokenExpires = time.Time{}
	if expired {
		p.sessionExpired = true
	}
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
