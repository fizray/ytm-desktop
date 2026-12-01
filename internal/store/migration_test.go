package store

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
	"ytmusic-desktop/internal/model"
)

func withConfigDir(t *testing.T, base string) {
	t.Helper()
	prev := userConfigDir
	userConfigDir = func() (string, error) { return base, nil }
	t.Cleanup(func() { userConfigDir = prev })
}

func TestDefaultDirFreshInstall(t *testing.T) {
	base := t.TempDir()
	withConfigDir(t, base)

	s, err := New("")
	if err != nil {
		t.Fatal(err)
	}
	wantDir := filepath.Join(base, "ytmd")
	if s.Dir != wantDir {
		t.Fatalf("default dir = %q, want %q", s.Dir, wantDir)
	}
	if _, err := os.Stat(wantDir); err != nil {
		t.Fatalf("default dir not created: %v", err)
	}
	entries, err := os.ReadDir(wantDir)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 0 {
		t.Fatalf("fresh install should not create migration artifacts, found %d entries", len(entries))
	}
}

func TestMigrateLegacyProfileCopiesFilesWithoutMutatingLegacyDir(t *testing.T) {
	base := t.TempDir()
	withConfigDir(t, base)

	legacyDir := filepath.Join(base, "ytmusic-desktop")
	if err := os.MkdirAll(filepath.Join(legacyDir, "webview"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(legacyDir, "cache-audio"), 0700); err != nil {
		t.Fatal(err)
	}

	legacyFiles := map[string][]byte{
		"state.json":                []byte(`{"queue":[{"id":"abcdefghijk","title":"Legacy Track","kind":"song"}],"index":0,"position":12.5,"volume":0.8,"quality":"highest","repeat":"off"}`),
		"listening-history.json":    []byte(`{"version":1,"events":[{"sessionId":"s1","trackId":"abcdefghijk","title":"Legacy Track","artist":"Artist","startedAt":"2026-01-01T00:00:00Z","durationSeconds":42}]}`),
		"search-history.json":       []byte(`["ambient","piano"]`),
		"scrobble-pending.json":     []byte(`[{"id":"p1"}]`),
		"listenbrainz-pending.json": []byte(`[{"id":"lb1"}]`),
		"listenbrainz-config.json":  []byte(`{"enabled":true}`),
		"listenbrainz-queue.json":   []byte(`[{"id":"q1"}]`),
		"features.json":             []byte(`{"musicOnly":true}`),
		"artwork-preferences.json":  []byte(`{"providers":["apple"]}`),
		"google.dpapi":              []byte("opaque-dpapi-google-bytes"),
		"lastfm.dpapi":              []byte("opaque-dpapi-lastfm-bytes"),
		"legacy.vault":              []byte("opaque-vault-bytes"),
	}
	for name, content := range legacyFiles {
		if err := os.WriteFile(filepath.Join(legacyDir, name), content, 0600); err != nil {
			t.Fatal(err)
		}
	}
	// Files/dirs/symlinks that must NOT be copied.
	if err := os.WriteFile(filepath.Join(legacyDir, "notes.txt"), []byte("ignore me"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacyDir, backupJournalName), []byte(`{"version":1}`), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacyDir, "webview", "cookies"), []byte("browser"), 0600); err != nil {
		t.Fatal(err)
	}
	secretTarget := filepath.Join(t.TempDir(), "outside.dpapi")
	if err := os.WriteFile(secretTarget, []byte("outside-secret"), 0600); err != nil {
		t.Fatal(err)
	}
	_ = os.Symlink(secretTarget, filepath.Join(legacyDir, "symlink.dpapi"))

	s, err := New("")
	if err != nil {
		t.Fatal(err)
	}
	targetDir := filepath.Join(base, "ytmd")
	if s.Dir != targetDir {
		t.Fatalf("dir = %q, want %q", s.Dir, targetDir)
	}

	// Verify all migratable files were copied accurately and legacy files remain untouched.
	for name, want := range legacyFiles {
		gotTarget, err := os.ReadFile(filepath.Join(targetDir, name))
		if err != nil {
			t.Fatalf("missing migrated file %s: %v", name, err)
		}
		if !bytes.Equal(gotTarget, want) {
			t.Fatalf("migrated %s content mismatch: got %q, want %q", name, gotTarget, want)
		}
		gotLegacy, err := os.ReadFile(filepath.Join(legacyDir, name))
		if err != nil || !bytes.Equal(gotLegacy, want) {
			t.Fatalf("legacy file %s was altered or removed: %v", name, err)
		}
	}

	// Verify state is readable through Store API.
	st, err := s.State()
	if err != nil {
		t.Fatalf("load migrated state: %v", err)
	}
	if len(st.Queue) != 1 || st.Queue[0].Title != "Legacy Track" || st.Position != 12.5 {
		t.Fatalf("unexpected migrated state: %+v", st)
	}

	// Verify non-migratable items were NOT copied.
	for _, excluded := range []string{"notes.txt", backupJournalName, "webview", "cache-audio", "symlink.dpapi"} {
		if _, err := os.Stat(filepath.Join(targetDir, excluded)); !os.IsNotExist(err) {
			t.Fatalf("excluded entry %s should not be migrated (err=%v)", excluded, err)
		}
	}
}

func TestMigrateLegacyProfileIdempotentWhenAlreadyMigrated(t *testing.T) {
	base := t.TempDir()
	withConfigDir(t, base)

	legacyDir := filepath.Join(base, "ytmusic-desktop")
	if err := os.MkdirAll(legacyDir, 0700); err != nil {
		t.Fatal(err)
	}
	legacyState := []byte(`{"queue":[{"id":"oldtrack123","title":"Old Track","kind":"song"}],"index":0,"position":5,"volume":0.5,"quality":"balanced","repeat":"off"}`)
	if err := os.WriteFile(filepath.Join(legacyDir, "state.json"), legacyState, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacyDir, "search-history.json"), []byte(`["old query"]`), 0600); err != nil {
		t.Fatal(err)
	}

	// First startup migrates legacy files.
	s1, err := New("")
	if err != nil {
		t.Fatal(err)
	}

	// User updates state and search history in ytmd.
	updated := model.DefaultState()
	updated.Queue = []model.Item{{ID: "newtrack123", Title: "New Track", Kind: "song"}}
	updated.Index = 0
	updated.Position = 99
	if err := s1.Write("state.json", updated); err != nil {
		t.Fatal(err)
	}
	if err := s1.Write("search-history.json", []string{"new query"}); err != nil {
		t.Fatal(err)
	}
	// Even if a new file appears later in legacyDir, already-migrated ytmd must not re-migrate.
	if err := os.WriteFile(filepath.Join(legacyDir, "late.dpapi"), []byte("late"), 0600); err != nil {
		t.Fatal(err)
	}

	// Second startup must preserve ytmd state and NOT re-copy from legacyDir.
	s2, err := New("")
	if err != nil {
		t.Fatal(err)
	}
	gotState, err := s2.State()
	if err != nil {
		t.Fatal(err)
	}
	if len(gotState.Queue) != 1 || gotState.Queue[0].Title != "New Track" || gotState.Position != 99 {
		t.Fatalf("second startup clobbered migrated state: %+v", gotState)
	}
	var gotSearch []string
	if err := s2.Read("search-history.json", &gotSearch); err != nil || len(gotSearch) != 1 || gotSearch[0] != "new query" {
		t.Fatalf("second startup clobbered search history: %#v %v", gotSearch, err)
	}
	if _, err := os.Stat(filepath.Join(s2.Dir, "late.dpapi")); !os.IsNotExist(err) {
		t.Fatalf("already-migrated profile re-copied late legacy file: %v", err)
	}
}

func TestMigrateLegacyProfileSkipsWhenTargetAlreadyHasState(t *testing.T) {
	base := t.TempDir()
	withConfigDir(t, base)

	legacyDir := filepath.Join(base, "ytmusic-desktop")
	targetDir := filepath.Join(base, "ytmd")
	if err := os.MkdirAll(legacyDir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(targetDir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacyDir, "state.json"), []byte(`{"queue":[],"index":-1,"position":1,"volume":0.2,"quality":"balanced","repeat":"off"}`), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacyDir, "google.dpapi"), []byte("legacy-session"), 0600); err != nil {
		t.Fatal(err)
	}
	targetState := []byte(`{"queue":[],"index":-1,"position":77,"volume":0.9,"quality":"highest","repeat":"all"}`)
	if err := os.WriteFile(filepath.Join(targetDir, "state.json"), targetState, 0600); err != nil {
		t.Fatal(err)
	}

	s, err := New("")
	if err != nil {
		t.Fatal(err)
	}
	st, err := s.State()
	if err != nil {
		t.Fatal(err)
	}
	if st.Position != 77 || st.Repeat != "all" {
		t.Fatalf("existing ytmd state was overwritten: %+v", st)
	}
	if _, err := os.Stat(filepath.Join(targetDir, "google.dpapi")); !os.IsNotExist(err) {
		t.Fatalf("copied legacy secret even though target state.json already existed")
	}
}

func TestExplicitDataDirNeverTriggersMigration(t *testing.T) {
	base := t.TempDir()
	withConfigDir(t, base)

	legacyDir := filepath.Join(base, "ytmusic-desktop")
	if err := os.MkdirAll(legacyDir, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacyDir, "state.json"), []byte(`{"queue":[],"index":-1,"position":42,"volume":0.5,"quality":"highest","repeat":"off"}`), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(legacyDir, "google.dpapi"), []byte("legacy-secret"), 0600); err != nil {
		t.Fatal(err)
	}

	// Test both an arbitrary QA dir and even a sibling explicitly named ytmd.
	for _, explicitDir := range []string{filepath.Join(base, "qa-isolated"), filepath.Join(base, "ytmd")} {
		s, err := New(explicitDir)
		if err != nil {
			t.Fatal(err)
		}
		if s.Dir != explicitDir {
			t.Fatalf("dir = %q, want %q", s.Dir, explicitDir)
		}
		entries, err := os.ReadDir(explicitDir)
		if err != nil {
			t.Fatal(err)
		}
		if len(entries) != 0 {
			t.Fatalf("explicit --data-dir %q triggered migration (%d files copied)", explicitDir, len(entries))
		}
	}
}
