package scrobble

import (
	"testing"
	"ytmusic-desktop/internal/model"
	"ytmusic-desktop/internal/store"
)

func TestLastFMQueueRejectsStaleListeningState(t *testing.T) {
	s, err := store.New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := s.SaveSecret("lastfm", Config{Session: "fixture-session"}); err != nil {
		t.Fatal(err)
	}
	m := New(s)
	before := m.ListeningState()
	if err := m.Pause(true); err != nil {
		t.Fatal(err)
	}
	if err := m.Pause(false); err != nil {
		t.Fatal(err)
	}
	track := model.Item{ID: "abcdefghijk", Title: "Track", Artist: "Artist", Duration: 180, Kind: "song"}
	if accepted, err := m.EnqueueForState("session", track, 123, &before); err != nil || accepted || m.Status().Pending != 0 {
		t.Fatal("stale eligibility queued", accepted, err)
	}
	current := m.ListeningState()
	if accepted, err := m.EnqueueForState("session", track, 123, &current); err != nil || !accepted || m.Status().Pending != 1 {
		t.Fatal("active eligibility not queued", accepted, err)
	}
}

func TestEligibleWithPolicy(t *testing.T) {
	if EligibleWithPolicy(20, 20, Policy{MinTrackSeconds: 5}) {
		t.Fatal("configured minimum lowered mandatory baseline")
	}
	p := Policy{MinTrackSeconds: 30, MinListenedSeconds: 45, MinPercent: 60}
	if EligibleWithPolicy(200, 100, p) {
		t.Fatal("percent/minimum threshold should reject")
	}
	if !EligibleWithPolicy(200, 130, p) {
		t.Fatal("expected configured scrobble threshold to accept")
	}
	if Eligible(120, 60) != true {
		t.Fatal("default half-track behavior changed")
	}
}
