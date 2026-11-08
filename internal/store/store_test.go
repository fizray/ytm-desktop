package store

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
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
