package music

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	youtube "github.com/kkdai/youtube/v2"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Stream struct {
	URL         string  `json:"url"`
	Mime        string  `json:"mime"`
	Bitrate     int     `json:"bitrate"`
	SampleRate  string  `json:"sampleRate"`
	Channels    int     `json:"channels"`
	Duration    float64 `json:"duration"`
	remote      string
	cacheID     string
	cacheTitle  string
	cacheArtist string
	itag        int
	userAgent   string
	length      int64
	expires     time.Time
}
type Resolver struct {
	mu        sync.Mutex
	clientMu  sync.Mutex
	client    youtube.Client
	HTTP      *http.Client
	streams   map[string]Stream
	diskCache *DiskCache
	account   *Client
	audioBase string
}

func (r *Resolver) SetDiskCache(cache *DiskCache) { r.mu.Lock(); r.diskCache = cache; r.mu.Unlock() }
func (r *Resolver) DiskCacheUsage() (int64, int64, error) {
	r.mu.Lock()
	c := r.diskCache
	r.mu.Unlock()
	if c == nil {
		return 0, 0, nil
	}
	return c.Usage()
}
func (r *Resolver) DiskCacheItems() ([]CachedRendition, error) {
	r.mu.Lock()
	c := r.diskCache
	r.mu.Unlock()
	if c == nil {
		return []CachedRendition{}, nil
	}
	return c.Items()
}
func (r *Resolver) ClearDiskCache() error {
	r.mu.Lock()
	c := r.diskCache
	r.mu.Unlock()
	if c == nil {
		return nil
	}
	return c.Clear()
}
func (r *Resolver) SetAudioCacheLimit(limit int64) error {
	r.mu.Lock()
	c := r.diskCache
	r.mu.Unlock()
	if c == nil {
		return nil
	}
	return c.SetLimit(limit)
}

type sessionTransport struct{ session func() Session }

func (t sessionTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	r := req.Clone(req.Context())
	if r.Context().Value(anonymousPlayerKey{}) != true && (r.URL.Hostname() == "www.youtube.com" || r.URL.Hostname() == "music.youtube.com") {
		if s := t.session(); s.Cookies != "" {
			r.Header.Set("Cookie", s.Cookies)
		}
	}
	return http.DefaultTransport.RoundTrip(r)
}
func NewResolver(c *Client) *Resolver {
	h := &http.Client{Timeout: 30 * time.Second, Transport: sessionTransport{c.Session}}
	return &Resolver{client: youtube.Client{HTTPClient: h}, HTTP: h, streams: map[string]Stream{}, account: c}
}
func (r *Resolver) Resolve(ctx context.Context, id, quality string) (Stream, error) {
	if r.account.Expired() {
		return Stream{}, errors.New("Sesi Google kedaluwarsa. Masuk kembali untuk melanjutkan")
	}
	r.clientMu.Lock()
	defer r.clientMu.Unlock()
	v, err := r.client.GetVideoContext(context.WithValue(ctx, anonymousPlayerKey{}, true), id)
	if err != nil {
		return Stream{}, errors.New("Audio belum dapat diambil dari YouTube. Coba lagi atau pilih lagu lain")
	}
	formats := []youtube.Format{}
	for _, f := range v.Formats {
		if strings.HasPrefix(f.MimeType, "audio/") {
			formats = append(formats, f)
		}
	}
	if len(formats) == 0 {
		return Stream{}, errors.New("Tidak ada stream audio yang tersedia")
	}
	sort.SliceStable(formats, func(i, j int) bool { return formats[i].Bitrate > formats[j].Bitrate })
	if quality == "balanced" {
		sort.SliceStable(formats, func(i, j int) bool { return abs(formats[i].Bitrate-128000) < abs(formats[j].Bitrate-128000) })
	}
	for _, f := range formats {
		remote := f.URL
		if remote == "" {
			continue
		}
		u, e := url.Parse(remote)
		if e != nil || u.Scheme != "https" || !strings.HasSuffix(u.Hostname(), ".googlevideo.com") {
			continue
		}
		// The provider signs the URL's original query. Preserve it byte-for-byte;
		// request byte ranges through the HTTP header instead of rewriting it.
		valid := f.ContentLength > 1024
		for _, offset := range []int64{0, f.ContentLength - 1024} {
			if !valid {
				break
			}
			_, e = r.readChunk(ctx, Stream{remote: remote, cacheID: id + "|" + strconv.Itoa(f.ItagNo), length: f.ContentLength, userAgent: mediaUserAgent}, offset, offset+1023)
			valid = e == nil
		}
		if !valid {
			continue
		}
		var tokenBytes [24]byte
		if _, e = rand.Read(tokenBytes[:]); e != nil {
			return Stream{}, e
		}
		token := hex.EncodeToString(tokenBytes[:])
		r.mu.Lock()
		base := r.audioBase
		r.mu.Unlock()
		s := Stream{URL: base + "/api/audio/" + token, Mime: f.MimeType, Bitrate: f.Bitrate, SampleRate: f.AudioSampleRate, Channels: f.AudioChannels, Duration: v.Duration.Seconds(), remote: remote, cacheID: id + "|" + strconv.Itoa(f.ItagNo), cacheTitle: v.Title, cacheArtist: v.Author, itag: f.ItagNo, userAgent: mediaUserAgent, length: f.ContentLength, expires: time.Now().Add(45 * time.Minute)}
		r.cacheStream(token, s)
		return s, nil
	}
	return Stream{}, errors.New("YouTube menolak stream audio yang tersedia. Playback belum dapat dimulai")
}
func (r *Resolver) cacheStream(token string, s Stream) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for key, old := range r.streams {
		if time.Now().After(old.expires) {
			delete(r.streams, key)
		}
	}
	for len(r.streams) >= 4 {
		oldest := ""
		var expiry time.Time
		for key, old := range r.streams {
			if oldest == "" || old.expires.Before(expiry) {
				oldest = key
				expiry = old.expires
			}
		}
		delete(r.streams, oldest)
	}
	r.streams[token] = s
}
func abs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

func (r *Resolver) ServeAudio(w http.ResponseWriter, req *http.Request) {
	token := strings.TrimPrefix(req.URL.Path, "/api/audio/")
	r.mu.Lock()
	s, ok := r.streams[token]
	r.mu.Unlock()
	if !ok || time.Now().After(s.expires) {
		http.Error(w, "Stream kedaluwarsa", 410)
		return
	}
	r.mu.Lock()
	cache := r.diskCache
	r.mu.Unlock()
	if cache != nil && req.Method != "HEAD" {
		key := streamCacheKey(s)
		release := cache.Pin(key)
		defer release()
	}
	start, end := int64(0), s.length-1
	partial := false
	if value := req.Header.Get("Range"); value != "" {
		var err error
		start, end, err = parseRange(value, s.length)
		if err != nil {
			w.Header().Set("Content-Range", fmt.Sprintf("bytes */%d", s.length))
			w.WriteHeader(416)
			return
		}
		partial = true
	}
	if s.length <= 0 {
		http.Error(w, "Panjang stream tidak tersedia", 502)
		return
	}
	// Validate the first complete upstream chunk before committing success.
	pos := start
	var first []byte
	if req.Method != "HEAD" {
		var err error
		first, err = r.readChunk(req.Context(), s, pos, min(pos+(1<<20)-1, end))
		if err != nil {
			http.Error(w, "Stream audio ditolak atau terputus", 502)
			return
		}
	}
	w.Header().Set("Content-Type", s.Mime)
	w.Header().Set("Accept-Ranges", "bytes")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Length", strconv.FormatInt(end-start+1, 10))
	if partial {
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, s.length))
		w.WriteHeader(206)
	}
	if req.Method == "HEAD" {
		return
	}
	for pos <= end {
		chunk := first
		if pos != start {
			var err error
			chunk, err = r.readChunk(req.Context(), s, pos, min(pos+(1<<20)-1, end))
			if err != nil {
				// Close a failed response instead of returning an apparently
				// complete partial body. net/http suppresses this sentinel.
				panic(http.ErrAbortHandler)
			}
		}
		n, err := w.Write(chunk)
		if err != nil || n != len(chunk) {
			return
		}
		if f, ok := w.(http.Flusher); ok {
			f.Flush()
		}
		pos += int64(len(chunk))
	}
}

func (r *Resolver) readChunk(ctx context.Context, s Stream, start, end int64) ([]byte, error) {
	r.mu.Lock()
	cache := r.diskCache
	r.mu.Unlock()
	cacheKey := streamCacheKey(s)
	if cache != nil {
		if data, ok := cache.Get(cacheKey, start, int(end-start+1)); ok {
			return data, nil
		}
	}
	for attempt := 0; attempt < 2; attempt++ {
		req, err := http.NewRequestWithContext(ctx, "GET", s.remote, nil)
		if err != nil {
			return nil, errors.New("Alamat stream tidak valid")
		}
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", start, end))
		agent := s.userAgent
		if agent == "" {
			agent = mediaUserAgent
		}
		req.Header.Set("User-Agent", agent)
		req.Header.Set("Origin", "https://www.youtube.com")
		res, err := r.HTTP.Do(req)
		if err == nil {
			expected := end - start + 1
			valid := res.StatusCode == 206 && res.Header.Get("Content-Range") == fmt.Sprintf("bytes %d-%d/%d", start, end, s.length)
			valid = valid || (res.StatusCode == 200 && start == 0 && end == s.length-1)
			if !valid {
				res.Body.Close()
				return nil, errors.New("Rentang audio ditolak layanan")
			}
			var data []byte
			data, err = io.ReadAll(io.LimitReader(res.Body, expected+1))
			res.Body.Close()
			if err == nil && int64(len(data)) == expected {
				if cache != nil && start%cacheChunkSize == 0 && int64(len(data)) <= cacheChunkSize {
					item := CachedRendition{ID: strings.SplitN(s.cacheID, "|", 2)[0], Itag: s.itag, Title: s.cacheTitle, Artist: s.cacheArtist}
					if s.cacheTitle != "" || s.cacheArtist != "" {
						_ = cache.PutRendition(cacheKey, start, data, item, s.length)
					} else {
						_ = cache.Put(cacheKey, start, data)
					}
				}
				return data, nil
			}
		}
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
	}
	return nil, errors.New("Potongan audio tidak lengkap")
}

func streamCacheKey(s Stream) string {
	identity := s.cacheID
	if identity == "" {
		identity = s.remote
	}
	return identity + "|" + strconv.FormatInt(s.length, 10) + "|" + s.Mime
}
func parseRange(value string, length int64) (int64, int64, error) {
	if !strings.HasPrefix(value, "bytes=") || strings.Contains(value, ",") || length <= 0 {
		return 0, 0, errors.New("range")
	}
	parts := strings.SplitN(strings.TrimPrefix(value, "bytes="), "-", 2)
	if len(parts) != 2 {
		return 0, 0, errors.New("range")
	}
	if parts[0] == "" {
		suffix, e := strconv.ParseInt(parts[1], 10, 64)
		if e != nil || suffix <= 0 {
			return 0, 0, errors.New("range")
		}
		if suffix > length {
			suffix = length
		}
		return length - suffix, length - 1, nil
	}
	start, e := strconv.ParseInt(parts[0], 10, 64)
	if e != nil || start < 0 || start >= length {
		return 0, 0, errors.New("range")
	}
	end := length - 1
	if parts[1] != "" {
		end, e = strconv.ParseInt(parts[1], 10, 64)
		if e != nil || end < start {
			return 0, 0, errors.New("range")
		}
		if end >= length {
			end = length - 1
		}
	}
	return start, end, nil
}
