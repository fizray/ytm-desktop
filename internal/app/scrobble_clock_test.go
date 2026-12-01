package app

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/scrobble"
)

func fixtureScrobbleTrack() model.Item {
	return model.Item{ID: "abcdefghijk", Title: "Track", Artist: "Artist", Kind: "song", Duration: 100}
}
func tickBody(position int) string {
	return fmt.Sprintf(`{"id":"session","position":%d,"playing":true}`, position)
}
func waitForPendingDrain(t *testing.T, pending func() int) {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for pending() > 0 && time.Now().Before(deadline) {
		time.Sleep(2 * time.Millisecond)
	}
	if n := pending(); n != 0 {
		t.Fatalf("async scrobble flush did not drain before cleanup: pending=%d", n)
	}
}

func TestListenBrainzEligibilityDoesNotConsumePausedListening(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := b.ListenBrainz.Configure("fixture-token-long-enough"); err != nil {
		t.Fatal(err)
	}
	b.Features.ListenBrainzEnabled = true
	h := b.Handler(nil)
	request := func(path, body string) {
		r := httptest.NewRequest("POST", path, strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	// Prevent external dispatch while retaining normal queue eligibility behavior.
	b.play = &playSession{ID: "session", Track: fixtureScrobbleTrack(), Timestamp: time.Now().Unix(), Playing: true, Excluded: true}
	b.play.ListenBrainzClock = scrobble.NewListeningClock(b.listenBrainzStateLocked())
	for position := 10; position <= 30; position += 10 {
		b.play.Last = time.Now().Add(-10 * time.Second)
		request("/api/playback/tick", tickBody(position))
	}
	if err := b.ListenBrainz.Pause(true); err != nil {
		t.Fatal(err)
	}
	for position := 40; position <= 60; position += 10 {
		b.play.Last = time.Now().Add(-10 * time.Second)
		request("/api/playback/tick", tickBody(position))
	}
	if b.play.LBSubmitted {
		t.Fatal("paused time consumed eligibility and permanently marked session submitted")
	}
	b.ListenBrainz.HTTP = &http.Client{Transport: testTransport(func(*http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(`{"status":"ok"}`))}, nil
	})}
	if err := b.ListenBrainz.Pause(false); err != nil {
		t.Fatal(err)
	}
	for position := 70; position <= 90; position += 10 {
		b.play.Last = time.Now().Add(-10 * time.Second)
		request("/api/playback/tick", tickBody(position))
	}
	if !b.play.LBSubmitted || b.play.ListenBrainzClock.Seconds != 50 || b.play.Listened != 90 {
		t.Fatal("resume did not separate service time from local time", b.play)
	}
	events := b.LocalHistory.Snapshot().Events
	if len(events) != 1 || events[0].DurationSeconds != 90 {
		t.Fatal("local listening lost paused-integration time", events)
	}
	waitForPendingDrain(t, func() int { return b.ListenBrainz.Status().Pending })
}

func TestListenBrainzCredentialAndShortDisableDoNotBackfill(t *testing.T) {
	for _, change := range []string{"token", "disable-cycle", "pause-cycle"} {
		t.Run(change, func(t *testing.T) {
			b, err := New(t.TempDir())
			if err != nil {
				t.Fatal(err)
			}
			if err := b.ListenBrainz.Configure("fixture-token-long-enough"); err != nil {
				t.Fatal(err)
			}
			b.Features.ListenBrainzEnabled = true
			b.ListenBrainz.HTTP = &http.Client{Transport: testTransport(func(*http.Request) (*http.Response, error) {
				return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(`{"status":"ok"}`))}, nil
			})}
			b.play = &playSession{ID: "session", Track: fixtureScrobbleTrack(), Timestamp: time.Now().Unix(), Playing: true, Excluded: true, ListenBrainzClock: scrobble.NewListeningClock(b.listenBrainzStateLocked())}
			h := b.Handler(nil)
			tick := func(position int) {
				b.play.Last = time.Now().Add(-10 * time.Second)
				r := httptest.NewRequest("POST", "/api/playback/tick", strings.NewReader(tickBody(position)))
				r.Header.Set("X-YTM-Client", "desktop")
				w := httptest.NewRecorder()
				h.ServeHTTP(w, r)
				if w.Code != 200 {
					t.Fatal(w.Code, w.Body.String())
				}
			}
			tick(10)
			tick(20)
			tick(30)
			switch change {
			case "token":
				if err := b.ListenBrainz.Configure("replacement-fixture-token"); err != nil {
					t.Fatal(err)
				}
			case "disable-cycle":
				for _, enabled := range []bool{false, true} {
					r := httptest.NewRequest("PUT", "/api/integrations/listenbrainz", strings.NewReader(fmt.Sprintf(`{"enabled":%t}`, enabled)))
					r.Header.Set("X-YTM-Client", "desktop")
					w := httptest.NewRecorder()
					h.ServeHTTP(w, r)
					if w.Code != 200 {
						t.Fatal(w.Code, w.Body.String())
					}
				}
			case "pause-cycle":
				if err := b.ListenBrainz.Pause(true); err != nil {
					t.Fatal(err)
				}
				if err := b.ListenBrainz.Pause(false); err != nil {
					t.Fatal(err)
				}
			}
			tick(40)
			tick(50)
			want := 40.0
			if change == "token" {
				want = 10
			}
			if b.play.LBSubmitted || b.play.ListenBrainzClock.Seconds != want {
				t.Fatal("integration change credited old/ambiguous time", b.play.ListenBrainzClock, b.play.LBSubmitted)
			}
			last := 60
			if change == "token" {
				last = 90
			}
			for position := 60; position <= last; position += 10 {
				tick(position)
			}
			if !b.play.LBSubmitted || b.play.ListenBrainzClock.Seconds != 50 {
				t.Fatal("eligible active listening did not submit", b.play)
			}
			waitForPendingDrain(t, func() int { return b.ListenBrainz.Status().Pending })
		})
	}
}

func TestLastFMEligibilityKeepsPausedTimeLocal(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := b.Store.SaveSecret("lastfm", scrobble.Config{Key: "fixture", Secret: "fixture", Session: "fixture-session", User: "fixture"}); err != nil {
		t.Fatal(err)
	}
	b.LastFM = scrobble.New(b.Store)
	b.LastFM.HTTP = &http.Client{Transport: testTransport(func(*http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(`{"scrobbles":{"@attr":{"accepted":1,"ignored":0}}}`))}, nil
	})}
	b.play = &playSession{ID: "session", Track: fixtureScrobbleTrack(), Timestamp: time.Now().Unix(), Playing: true, LastFMClock: scrobble.NewListeningClock(b.LastFM.ListeningState())}
	h := b.Handler(nil)
	tick := func(position int) {
		b.play.Last = time.Now().Add(-10 * time.Second)
		r := httptest.NewRequest("POST", "/api/playback/tick", strings.NewReader(tickBody(position)))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	tick(10)
	tick(20)
	tick(30)
	if err := b.LastFM.Pause(true); err != nil {
		t.Fatal(err)
	}
	tick(40)
	tick(50)
	tick(60)
	if b.play.Submitted {
		t.Fatal("paused Last.fm session consumed eligibility")
	}
	if err := b.LastFM.Pause(false); err != nil {
		t.Fatal(err)
	}
	tick(70)
	tick(80)
	tick(90)
	if !b.play.Submitted || b.play.LastFMClock.Seconds != 50 || b.play.Listened != 90 {
		t.Fatal("Last.fm active clock differs", b.play)
	}
	waitForPendingDrain(t, func() int { return b.LastFM.Status().Pending })
}
