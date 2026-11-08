package store

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestListeningHistorySessionUpsertAndValidatedRestore(t *testing.T) {
	s, err := OpenListeningHistory(filepath.Join(t.TempDir(), "history.json"))
	if err != nil {
		t.Fatal(err)
	}
	e := ListeningEvent{SessionID: "session-1", TrackID: "track-1", Title: "Song", Artist: "Artist", StartedAt: time.Now().UTC(), DurationSeconds: 10}
	if err = s.Record(e); err != nil {
		t.Fatal(err)
	}
	e.DurationSeconds = 20
	if err = s.Record(e); err != nil {
		t.Fatal(err)
	}
	b, err := s.Export()
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Snapshot().Events) != 1 || s.Snapshot().Events[0].DurationSeconds != 20 {
		t.Fatal("session was duplicated or duration not updated")
	}
	reopened, err := OpenListeningHistory(filepath.Join(t.TempDir(), "other.json"))
	if err != nil {
		t.Fatal(err)
	}
	if err = reopened.Import(b); err != nil {
		t.Fatal(err)
	}
	before := reopened.Snapshot()
	bad, _ := json.Marshal(ListeningHistory{Version: 99})
	if err = reopened.Import(bad); err == nil {
		t.Fatal("accepted unknown schema version")
	}
	if len(reopened.Snapshot().Events) != len(before.Events) {
		t.Fatal("invalid import changed data")
	}
}

func TestListeningHistoryRecordLeavesMemoryUnchangedWhenPersistenceFails(t *testing.T) {
	root := t.TempDir()
	block := filepath.Join(root, "parent-file")
	if err := os.WriteFile(block, []byte("x"), 0600); err != nil {
		t.Fatal(err)
	}
	s, err := OpenListeningHistory(filepath.Join(block, "history.json"))
	if err != nil {
		t.Fatal(err)
	}
	e := ListeningEvent{SessionID: "session", TrackID: "track", Title: "Song", Artist: "Artist", StartedAt: time.Now().UTC(), DurationSeconds: 9}
	if err = s.Record(e); err == nil {
		t.Fatal("expected persistence error")
	}
	if got := s.Snapshot(); len(got.Events) != 0 {
		t.Fatalf("failed write changed memory: %+v", got.Events)
	}
}
