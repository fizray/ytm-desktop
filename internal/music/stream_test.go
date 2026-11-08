package music

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestRelayRejectsDeniedOrInvalidFirstChunkBeforeSuccess(t *testing.T) {
	for _, tc := range []struct {
		name     string
		status   int
		cr, body string
	}{
		{"forbidden", 403, "", ""}, {"wrong offset", 206, "bytes 4-7/8", "12345678"},
		{"short body", 206, "bytes 0-7/8", "12"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := NewResolver(New())
			r.streams["test"] = Stream{remote: "https://example.googlevideo.com/audio", length: 8, expires: time.Now().Add(time.Minute)}
			calls := 0
			r.HTTP = &http.Client{Transport: historyTransport(func(*http.Request) (*http.Response, error) {
				calls++
				return &http.Response{StatusCode: tc.status, Header: http.Header{"Content-Range": {tc.cr}}, Body: io.NopCloser(strings.NewReader(tc.body))}, nil
			})}
			w := httptest.NewRecorder()
			req := httptest.NewRequest("GET", "/api/audio/test", nil)
			req.Header.Set("Range", "bytes=0-")
			r.ServeAudio(w, req)
			if w.Code != 502 || w.Header().Get("Content-Range") != "" {
				t.Fatalf("false partial success: status=%d range=%q", w.Code, w.Header().Get("Content-Range"))
			}
			if calls > 2 {
				t.Fatalf("unbounded retry: %d", calls)
			}
		})
	}
}

func TestAudioServerFlushesFirstChunkBeforeLaterChunkCompletes(t *testing.T) {
	r := NewResolver(New())
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err := r.StartAudioServer(ctx); err != nil {
		t.Fatal(err)
	}
	data := bytes.Repeat([]byte{42}, (1<<20)+8)
	release := make(chan struct{})
	defer close(release)
	r.streams["test"] = Stream{remote: "https://example.googlevideo.com/audio", length: int64(len(data)), expires: time.Now().Add(time.Minute)}
	r.HTTP = &http.Client{Transport: historyTransport(func(req *http.Request) (*http.Response, error) {
		start, end, err := parseRange(req.Header.Get("Range"), int64(len(data)))
		if err != nil {
			return nil, err
		}
		if start > 0 {
			select {
			case <-release:
			case <-req.Context().Done():
				return nil, req.Context().Err()
			}
		}
		return &http.Response{StatusCode: 206, Header: http.Header{"Content-Range": {fmt.Sprintf("bytes %d-%d/%d", start, end, len(data))}}, Body: io.NopCloser(bytes.NewReader(data[start : end+1]))}, nil
	})}
	client := &http.Client{Timeout: 2 * time.Second}
	res, err := client.Get(r.audioBase + "/api/audio/test")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	first := make([]byte, 1<<20)
	if _, err = io.ReadFull(res.Body, first); err != nil {
		t.Fatal("first chunk was not progressively available:", err)
	}
	if !bytes.Equal(first, data[:1<<20]) {
		t.Fatal("corrupt first chunk")
	}
}

func TestAudioServerLimitsMediaSourceReadOrigins(t *testing.T) {
	r := NewResolver(New())
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err := r.StartAudioServer(ctx); err != nil {
		t.Fatal(err)
	}
	for _, origin := range []string{"http://wails.localhost", "https://wails.localhost", "http://127.0.0.1:5173", "https://unrelated.example"} {
		req, _ := http.NewRequest("GET", r.audioBase+"/api/audio/missing", nil)
		req.Header.Set("Origin", origin)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if origin == "https://unrelated.example" {
			if res.StatusCode != 403 || res.Header.Get("Access-Control-Allow-Origin") != "" {
				t.Fatal("untrusted origin could read media")
			}
		} else if res.StatusCode != 410 || res.Header.Get("Access-Control-Allow-Origin") != origin || res.Header.Get("Access-Control-Allow-Credentials") != "" {
			t.Fatalf("wrong media access contract for %s: %d %v", origin, res.StatusCode, res.Header)
		}
	}
}

func TestMediaRangeRejectsDeniedTail(t *testing.T) {
	// Provider grants the prefix but denies its tail. Never hand such a ticket
	// to the browser, even though the initial 1024-byte probe would succeed.
	r := NewResolver(New())
	s := Stream{remote: "https://example.googlevideo.com/audio", length: 4096}
	r.HTTP = &http.Client{Transport: historyTransport(func(req *http.Request) (*http.Response, error) {
		if req.Header.Get("Range") != "bytes=0-1023" {
			return &http.Response{StatusCode: 403, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(""))}, nil
		}
		return &http.Response{StatusCode: 206, Header: http.Header{"Content-Range": {"bytes 0-1023/4096"}}, Body: io.NopCloser(bytes.NewReader(make([]byte, 1024)))}, nil
	})}
	if _, err := r.readChunk(context.Background(), s, 0, 1023); err != nil {
		t.Fatal(err)
	}
	if _, err := r.readChunk(context.Background(), s, 3072, 4095); err == nil {
		t.Fatal("prefix-only stream accepted")
	}
}

func TestRelayPreservesSignedURLAcrossChunkBoundary(t *testing.T) {
	r := NewResolver(New())
	const signed = "sig=raw%2Fsignature&value=a%20b&list=a%2Cb"
	data := bytes.Repeat([]byte{0x5a}, (2<<20)+37)
	r.streams["signed"] = Stream{Mime: "audio/webm", remote: "https://example.googlevideo.com/videoplayback?" + signed, length: int64(len(data)), expires: time.Now().Add(time.Minute)}
	var offsets []int64
	r.HTTP = &http.Client{Transport: historyTransport(func(req *http.Request) (*http.Response, error) {
		// Reproduce the provider: a rewritten query can return the prefix,
		// but rejects requests for the rest of the signed resource.
		rangeValue := req.Header.Get("Range")
		if req.URL.RawQuery != signed {
			rangeValue = "bytes=" + req.URL.Query().Get("range")
			if !strings.HasPrefix(rangeValue, "bytes=0-") {
				return &http.Response{StatusCode: 403, Body: io.NopCloser(strings.NewReader("")), Header: make(http.Header)}, nil
			}
		}
		start, end, err := parseRange(rangeValue, int64(len(data)))
		if err != nil {
			return nil, err
		}
		offsets = append(offsets, start)
		return &http.Response{StatusCode: 206, Body: io.NopCloser(bytes.NewReader(data[start : end+1])), ContentLength: end - start + 1, Header: http.Header{"Content-Range": {fmt.Sprintf("bytes %d-%d/%d", start, end, len(data))}}}, nil
	})}
	w := httptest.NewRecorder()
	request := httptest.NewRequest("GET", "/api/audio/signed", nil)
	request.Header.Set("Range", "bytes=0-")
	r.ServeAudio(w, request)
	if w.Body.Len() != len(data) {
		t.Fatalf("signed stream truncated at chunk boundary: got %d of %d bytes; offsets=%v", w.Body.Len(), len(data), offsets)
	}
	if len(offsets) != 3 || offsets[1] != (1<<20) {
		t.Fatalf("missing later ranges: %v", offsets)
	}
}

func TestActiveAudioDoesNotWaitForNextTrackResolution(t *testing.T) {
	r := NewResolver(New())
	r.streams["active"] = Stream{Mime: "audio/wav", remote: "https://example.googlevideo.com/audio", length: 8, expires: time.Now().Add(time.Minute)}
	r.HTTP = &http.Client{Transport: historyTransport(func(req *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 206, Body: io.NopCloser(strings.NewReader("12345678")), Header: http.Header{"Content-Range": {"bytes 0-7/8"}}}, nil
	})}
	// The resolver's non-concurrent library client is occupied by a slow prefetch.
	r.clientMu.Lock()
	defer r.clientMu.Unlock()
	done := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		w := httptest.NewRecorder()
		req := httptest.NewRequest("GET", "/api/audio/active", nil)
		req.Header.Set("Range", "bytes=0-7")
		r.ServeAudio(w, req)
		done <- w
	}()
	select {
	case out := <-done:
		if out.Code != 206 || out.Body.String() != "12345678" {
			t.Fatalf("stream unavailable during prefetch: %d %q", out.Code, out.Body.String())
		}
	case <-time.After(time.Second):
		t.Fatal("active audio blocked on next track resolver")
	}
}

func TestStreamCacheRetainsRecentActiveAndPreloadedTickets(t *testing.T) {
	r := NewResolver(New())
	for i := 0; i < 8; i++ {
		r.cacheStream(string(rune('a'+i)), Stream{expires: time.Now().Add(time.Duration(i+1) * time.Minute)})
	}
	if len(r.streams) != 4 {
		t.Fatalf("unbounded cache: %d", len(r.streams))
	}
	for _, key := range []string{"g", "h"} {
		if _, ok := r.streams[key]; !ok {
			t.Fatalf("recent active/preload stream %s was evicted", key)
		}
	}
}
