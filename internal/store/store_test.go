package store

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
	"ytmusic-desktop/internal/model"
)

func TestPersistenceAndVault(t *testing.T) {
	s, e := New(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	state := model.DefaultState()
	state.Queue = []model.Item{{ID: "abcdefghijk", Title: "Track", Kind: "song"}, {ID: "manualtrack", Title: "Manual", Kind: "song", QueueSource: "manual"}}
	state.Index = 0
	state.Position = 47.5
	state.Shuffle = true
	state.Repeat = "one"
	if e = s.Write("state.json", state); e != nil {
		t.Fatal(e)
	}
	loaded, e := s.State()
	if e != nil || loaded.Position != 47.5 || len(loaded.Queue) != 2 {
		t.Fatalf("restore: %+v %v", loaded, e)
	}
	if loaded.Queue[1].QueueSource != "manual" {
		t.Fatal("manual queue source lost during restore")
	}
	if !loaded.Shuffle || loaded.Repeat != "one" {
		t.Fatal("playback preferences lost during restore")
	}
	secret := map[string]string{"session": "sensitive-test-value"}
	if e = s.SaveSecret("test", secret); e != nil {
		t.Fatal(e)
	}
	raw, e := os.ReadFile(filepath.Join(s.Dir, "test.dpapi"))
	if e != nil {
		t.Fatal(e)
	}
	if bytes.Contains(raw, []byte(secret["session"])) {
		t.Fatal("secret written in plaintext")
	}
	var decoded map[string]string
	if e = s.LoadSecret("test", &decoded); e != nil || decoded["session"] != secret["session"] {
		t.Fatalf("vault round trip: %v", e)
	}
	if e = s.DeleteSecret("test"); e != nil {
		t.Fatal(e)
	}
}

func TestBackupRestoreJournalRecoversOldSnapshotAtEveryFileBoundary(t *testing.T) {
	for crashAfter := 1; crashAfter <= 4; crashAfter++ {
		t.Run(string(rune('0'+crashAfter)), func(t *testing.T) {
			dir := t.TempDir()
			s, err := New(dir)
			if err != nil {
				t.Fatal(err)
			}
			oldValues := map[string]any{
				"state.json":               map[string]any{"version": 1, "marker": "old"},
				"features.json":            map[string]any{"version": 1, "marker": "old"},
				"artwork-preferences.json": map[string]any{"version": 1, "marker": "old"},
				"search-history.json":      []string{"old query"},
			}
			newValues := map[string]any{
				"state.json":               map[string]any{"version": 1, "marker": "new"},
				"features.json":            map[string]any{"version": 1, "marker": "new"},
				"artwork-preferences.json": map[string]any{"version": 1, "marker": "new"},
				"search-history.json":      []string{"new query"},
			}
			for name, value := range oldValues {
				if err := s.Write(name, value); err != nil {
					t.Fatal(err)
				}
			}
			oldHistory := []byte(`{"version":1,"events":[{"sessionId":"old","trackId":"old-track","title":"Old","artist":"Artist","startedAt":"2026-01-01T00:00:00Z","durationSeconds":10}]}`)
			if err := os.WriteFile(filepath.Join(dir, "listening-history.json"), oldHistory, 0600); err != nil {
				t.Fatal(err)
			}
			secret := []byte("synthetic-dpapi-secret-bytes")
			if err := os.WriteFile(filepath.Join(dir, "signature.dpapi"), secret, 0600); err != nil {
				t.Fatal(err)
			}
			writes := 0
			s.restoreHook = func(boundary, _ string) error {
				if boundary == "replace" {
					writes++
					if writes == crashAfter {
						return errSimulatedRestoreCrash
					}
				}
				return nil
			}
			if err := s.WriteBatch(newValues); err != errSimulatedRestoreCrash {
				t.Fatalf("interruption error = %v", err)
			}
			reopened, err := New(dir)
			if err != nil {
				t.Fatal(err)
			}
			for name := range oldValues {
				var got, want any
				gotBytes, err := os.ReadFile(filepath.Join(dir, name))
				if err != nil {
					t.Fatal(err)
				}
				wantBytes, _ := json.Marshal(oldValues[name])
				if json.Unmarshal(gotBytes, &got) != nil || json.Unmarshal(wantBytes, &want) != nil {
					t.Fatalf("invalid recovered %s", name)
				}
				gotJSON, _ := json.Marshal(got)
				wantJSON, _ := json.Marshal(want)
				if !bytes.Equal(gotJSON, wantJSON) {
					t.Fatalf("%s is not old snapshot: %s", name, gotBytes)
				}
			}
			historyBytes, err := os.ReadFile(filepath.Join(dir, "listening-history.json"))
			if err != nil || !bytes.Contains(historyBytes, []byte(`"sessionId":"old"`)) {
				t.Fatalf("history recovery: %s %v", historyBytes, err)
			}
			gotSecret, err := os.ReadFile(filepath.Join(dir, "signature.dpapi"))
			if err != nil || !bytes.Equal(gotSecret, secret) {
				t.Fatalf("secret changed: %x %v", gotSecret, err)
			}
			if _, err = os.Stat(filepath.Join(dir, backupJournalName)); !os.IsNotExist(err) {
				t.Fatalf("journal remains after recovery: %v", err)
			}
			_ = reopened
		})
	}
}

func TestBackupRestoreJournalCommitsAllFilesAndRemovesJournal(t *testing.T) {
	dir := t.TempDir()
	s, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	values := map[string]any{
		"state.json":               map[string]any{"version": 1, "marker": "new"},
		"features.json":            map[string]any{"version": 1, "marker": "new"},
		"artwork-preferences.json": map[string]any{"version": 1, "marker": "new"},
		"search-history.json":      []string{"new query"},
	}
	for _, name := range backupRestoreFiles {
		if name == "listening-history.json" {
			continue
		}
		value := any(map[string]any{"version": 1, "marker": "old"})
		if name == "search-history.json" {
			value = []string{"old query"}
		}
		if err := s.Write(name, value); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.WriteBatch(values); err != nil {
		t.Fatal(err)
	}
	if err := s.Read("state.json", &map[string]any{}); err == nil {
		t.Fatal("reads should be blocked while the restore awaits history commit")
	}
	history, err := OpenListeningHistory(filepath.Join(dir, "listening-history.json"))
	if err != nil {
		t.Fatal(err)
	}
	newHistory, _ := json.Marshal(ListeningHistory{Version: 1, Events: []ListeningEvent{{SessionID: "new", TrackID: "new-track", Title: "New", Artist: "Artist", StartedAt: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), DurationSeconds: 20}}})
	if err := history.Import(newHistory); err != nil {
		t.Fatal(err)
	}
	reopened, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"state.json", "features.json", "artwork-preferences.json", "search-history.json"} {
		if name == "search-history.json" {
			var got []string
			if err := reopened.Read(name, &got); err != nil || len(got) != 1 || got[0] != "new query" {
				t.Fatalf("search history did not commit new snapshot: %#v %v", got, err)
			}
			continue
		}
		var got map[string]any
		if err := reopened.Read(name, &got); err != nil || got["marker"] != "new" {
			t.Fatalf("%s did not commit new snapshot: %#v %v", name, got, err)
		}
	}
	loadedHistory, err := OpenListeningHistory(filepath.Join(dir, "listening-history.json"))
	if err != nil || len(loadedHistory.Snapshot().Events) != 1 || loadedHistory.Snapshot().Events[0].SessionID != "new" {
		t.Fatalf("history did not commit: %+v %v", loadedHistory, err)
	}
	if _, err = os.Stat(filepath.Join(dir, backupJournalName)); !os.IsNotExist(err) {
		t.Fatalf("journal remains after success: %v", err)
	}
}
func TestRejectInvalidState(t *testing.T) {
	s := model.DefaultState()
	s.Repeat = "invalid"
	if ValidateState(s) == nil {
		t.Fatal("accepted unknown repeat mode")
	}
	s.Repeat = ""
	s.Queue = []model.Item{{ID: "x", Kind: "song"}}
	if ValidateState(s) == nil {
		t.Fatal("accepted missing active index")
	}
	s.Index = 0
	s.Volume = 2
	if ValidateState(s) == nil {
		t.Fatal("accepted invalid volume")
	}
	s.Volume = .7
	s.Queue[0].Kind = "album"
	if ValidateState(s) == nil {
		t.Fatal("accepted album in audio queue")
	}
}
