package music

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// History reports only real playback intervals. HTTP delivery never establishes
// that Google has actually incorporated the activity into the user's account.
type History struct {
	client   *Client
	mu       sync.Mutex
	sessions map[string]*historySession
	message  string
}
type interval struct{ Start, End float64 }
type historySession struct {
	mu        sync.Mutex
	send      sync.Mutex
	ctx       context.Context
	cancel    context.CancelFunc
	cookies   string
	cpn       string
	urls      map[string]string
	intervals []interval
	heard     float64
	reported  float64
	atr       bool
	closed    bool
	ready     bool
}

func NewHistory(c *Client) *History {
	return &History{client: c, sessions: map[string]*historySession{}, message: "Pelaporan aktivitas akun belum diuji"}
}
func (h *History) Status() map[string]string {
	h.mu.Lock()
	defer h.mu.Unlock()
	return map[string]string{"status": "unverified", "message": h.message}
}
func (h *History) messageIs(message string) { h.mu.Lock(); h.message = message; h.mu.Unlock() }
func trackingURL(raw string) bool {
	u, e := url.Parse(raw)
	return e == nil && u.Scheme == "https" && (u.Hostname() == "youtube.com" || strings.HasSuffix(u.Hostname(), ".youtube.com")) && strings.HasPrefix(u.Path, "/api/stats/") && u.User == nil
}

func (c *Client) timestamp(ctx context.Context, videoID string) (int, error) {
	c.mu.RLock()
	stamp, script := c.signatureTimestamp, c.playerURL
	c.mu.RUnlock()
	if stamp > 0 {
		return stamp, nil
	}
	if script == "" {
		if e := c.Bootstrap(ctx); e != nil {
			return 0, e
		}
		c.mu.RLock()
		script = c.playerURL
		c.mu.RUnlock()
	}
	if script == "" {
		req, _ := http.NewRequestWithContext(ctx, "GET", "https://www.youtube.com/embed/"+url.PathEscape(videoID)+"?html5=1", nil)
		req.Header.Set("User-Agent", userAgent)
		res, err := c.HTTP.Do(req)
		if err != nil {
			return 0, errors.New("Metadata player tidak dapat dimuat")
		}
		defer res.Body.Close()
		data, err := io.ReadAll(io.LimitReader(res.Body, 4<<20))
		if err != nil {
			return 0, err
		}
		match := regexp.MustCompile(`"jsUrl"\s*:\s*"([^"]+)"`).FindSubmatch(data)
		if len(match) == 2 {
			script = strings.ReplaceAll(string(match[1]), `\/`, `/`)
			if strings.HasPrefix(script, "/") {
				script = "https://www.youtube.com" + script
			}
			c.mu.Lock()
			c.playerURL = script
			c.mu.Unlock()
		}
	}
	u, e := url.Parse(script)
	if e != nil || u.Scheme != "https" || !strings.HasSuffix(u.Hostname(), ".youtube.com") || !strings.HasPrefix(u.Path, "/s/player/") {
		return 0, errors.New("Script player resmi belum tersedia untuk pelaporan akun")
	}
	req, _ := http.NewRequestWithContext(ctx, "GET", script, nil)
	req.Header.Set("User-Agent", userAgent)
	res, e := c.HTTP.Do(req)
	if e != nil {
		return 0, e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return 0, errors.New("Script player tidak dapat dimuat")
	}
	b, e := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if e != nil {
		return 0, e
	}
	m := regexp.MustCompile(`signatureTimestamp\s*[:=]\s*(\d+)`).FindSubmatch(b)
	if len(m) != 2 {
		return 0, errors.New("Timestamp player belum dapat dibaca")
	}
	stamp, e = strconv.Atoi(string(m[1]))
	if e != nil {
		return 0, e
	}
	c.mu.Lock()
	c.signatureTimestamp = stamp
	c.mu.Unlock()
	return stamp, nil
}

func (h *History) Start(id, videoID string) {
	session := h.client.Session()
	if session.Cookies == "" {
		h.messageIs("Masuk Google untuk mengirim aktivitas mendengarkan")
		return
	}
	var raw [12]byte
	if _, e := rand.Read(raw[:]); e != nil {
		return
	}
	sessionCtx, cancelSession := context.WithCancel(context.Background())
	s := &historySession{ctx: sessionCtx, cancel: cancelSession, cookies: session.Cookies, cpn: base64.RawURLEncoding.EncodeToString(raw[:]), urls: map[string]string{}, intervals: []interval{}}
	h.mu.Lock()
	h.sessions[id] = s
	h.mu.Unlock()
	go func() {
		ctx, cancel := context.WithTimeout(s.ctx, 25*time.Second)
		defer cancel()
		defer func() {
			s.mu.Lock()
			ready := s.ready
			s.mu.Unlock()
			if !ready {
				h.mu.Lock()
				delete(h.sessions, id)
				h.mu.Unlock()
				s.cancel()
			}
		}()
		stamp, e := h.client.timestamp(ctx, videoID)
		if e != nil {
			h.messageIs("Pelaporan akun belum siap: " + e.Error())
			return
		}
		h.client.mu.RLock()
		version := h.client.version
		h.client.mu.RUnlock()
		signed := New()
		signed.HTTP = h.client.HTTP
		signed.version = version
		signed.SetSession(session)
		raw, e := signed.Request(ctx, "player", map[string]any{"videoId": videoID, "contentCheckOk": true, "racyCheckOk": true, "playbackContext": map[string]any{"contentPlaybackContext": map[string]any{"signatureTimestamp": stamp, "html5Preference": "HTML5_PREF_WANTS", "referer": origin + "/watch?v=" + videoID}}})
		if e != nil {
			h.messageIs("Pelaporan akun gagal menyiapkan player")
			return
		}
		tracking := object(raw["playbackTracking"])
		urls := map[string]string{}
		for name, key := range map[string]string{"playback": "videostatsPlaybackUrl", "watchtime": "videostatsWatchtimeUrl", "atr": "atrUrl"} {
			value := str(nested(tracking, key, "baseUrl"))
			if trackingURL(value) {
				urls[name] = value
			}
		}
		if urls["playback"] == "" {
			h.messageIs("YouTube belum memberi data pelaporan akun untuk lagu ini")
			return
		}
		s.mu.Lock()
		s.urls = urls
		s.ready = true
		s.mu.Unlock()
		if e = h.ping(ctx, s, "playback", nil); e != nil {
			h.messageIs("Pengiriman awal aktivitas Google gagal")
			return
		}
		h.messageIs("Pelaporan dikirim; hasil pada akun Google belum diverifikasi")
		h.flush(id, true)
	}()
}
func (h *History) Tick(id string, position, delta float64, playing bool) {
	h.mu.Lock()
	s := h.sessions[id]
	h.mu.Unlock()
	if s == nil {
		return
	}
	s.mu.Lock()
	if delta > 0 && !s.closed {
		start := position - delta
		if start < 0 {
			start = 0
		}
		n := len(s.intervals)
		if n > 0 && start-s.intervals[n-1].End < 1.5 && start >= s.intervals[n-1].End-1.5 {
			s.intervals[n-1].End = position
		} else {
			s.intervals = append(s.intervals, interval{start, position})
		}
		s.heard += delta
	}
	shouldFlush := s.ready && ((!s.atr && s.heard >= 5) || s.heard-s.reported >= 30 || !playing)
	s.mu.Unlock()
	if shouldFlush {
		go h.flush(id, false)
	}
}
func (h *History) End(id string) {
	h.mu.Lock()
	s := h.sessions[id]
	h.mu.Unlock()
	if s == nil {
		return
	}
	s.mu.Lock()
	s.closed = true
	s.mu.Unlock()
	go h.flush(id, false)
}
func (h *History) Reset() {
	h.mu.Lock()
	for _, s := range h.sessions {
		s.cancel()
	}
	h.sessions = map[string]*historySession{}
	h.message = "Aktivitas akun belum diverifikasi"
	h.mu.Unlock()
}
func (h *History) ping(ctx context.Context, s *historySession, name string, extra url.Values) error {
	s.mu.Lock()
	base := s.urls[name]
	cookie, cpn := s.cookies, s.cpn
	s.mu.Unlock()
	if !trackingURL(base) {
		return errors.New("URL pelaporan tidak tersedia")
	}
	u, _ := url.Parse(base)
	q := u.Query()
	q.Set("cpn", cpn)
	if name != "atr" {
		h.client.mu.RLock()
		version := h.client.version
		h.client.mu.RUnlock()
		q.Set("c", "WEB_REMIX")
		q.Set("cver", version)
		q.Set("cplayer", "UNIPLAYER")
		q.Set("ver", "2")
		q.Set("hl", "en")
		q.Set("cr", "ID")
	}
	for k, values := range extra {
		if len(values) > 0 {
			q.Set(k, values[0])
		}
	}
	u.RawQuery = q.Encode()
	req, _ := http.NewRequestWithContext(ctx, "GET", u.String(), nil)
	req.Header.Set("Cookie", cookie)
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Origin", origin)
	res, e := h.client.HTTP.Do(req)
	if e != nil {
		return e
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return fmt.Errorf("Pelaporan HTTP %d", res.StatusCode)
	}
	return nil
}
func (h *History) flush(id string, initial bool) {
	h.mu.Lock()
	s := h.sessions[id]
	h.mu.Unlock()
	if s == nil || !s.send.TryLock() {
		return
	}
	defer s.send.Unlock()
	s.mu.Lock()
	if !s.ready {
		s.mu.Unlock()
		return
	}
	heard, closed, atr := s.heard, s.closed, s.atr
	parts := append([]interval{}, s.intervals...)
	s.mu.Unlock()
	ctx, cancel := context.WithTimeout(s.ctx, 10*time.Second)
	defer cancel()
	if heard >= 5 && !atr {
		if e := h.ping(ctx, s, "atr", nil); e == nil {
			s.mu.Lock()
			s.atr = true
			s.mu.Unlock()
		}
	}
	if len(parts) == 0 || initial && !closed {
		return
	}
	starts, ends := []string{}, []string{}
	for _, part := range parts {
		starts = append(starts, strconv.FormatFloat(part.Start, 'f', 2, 64))
		ends = append(ends, strconv.FormatFloat(part.End, 'f', 2, 64))
	}
	q := url.Values{"st": {strings.Join(starts, ",")}, "et": {strings.Join(ends, ",")}, "cmt": {strconv.FormatFloat(parts[len(parts)-1].End, 'f', 2, 64)}}
	if closed {
		q.Set("final", "1")
		q.Set("state", "paused")
	} else {
		q.Set("state", "playing")
	}
	if e := h.ping(ctx, s, "watchtime", q); e != nil {
		h.messageIs("Pelaporan waktu dengar gagal; hasil akun belum diverifikasi")
		return
	}
	s.mu.Lock()
	s.reported = heard
	s.mu.Unlock()
	h.messageIs("Pelaporan dikirim; hasil pada akun Google belum diverifikasi")
	if closed {
		h.mu.Lock()
		delete(h.sessions, id)
		h.mu.Unlock()
		s.cancel()
	}
}
