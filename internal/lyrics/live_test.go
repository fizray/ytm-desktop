package lyrics

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"testing"
	"time"
)

func TestLiveLRCLIBPublicRead(t *testing.T) {
	if os.Getenv("YTM_LIVE_LYRICS") != "1" {
		t.Skip("explicit public-provider probe only")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	track := Track{Title: "Never Gonna Give You Up", Artist: "Rick Astley", Album: "Whenever You Need Somebody", Duration: 213 * time.Second}
	provider := LRCLIB{HTTP: &http.Client{Timeout: 15 * time.Second}}
	document, err := provider.Lookup(ctx, track)
	if err != nil {
		t.Fatal(err)
	}
	if len(document.Lines) == 0 || document.Plain == "" {
		t.Fatal("expected non-empty synchronized lyrics for probe track")
	}
	words := 0
	for i, line := range document.Lines {
		if line.Start < 0 || i > 0 && line.Start < document.Lines[i-1].Start {
			t.Fatal("provider returned invalid line timing")
		}
		words += len(line.Words)
		for j, word := range line.Words {
			if word.Start < 0 || j > 0 && word.Start < line.Words[j-1].Start {
				t.Fatalf("provider returned invalid word timing at line=%d word=%d previous=%v current=%v", i, j, line.Words[max(0, j-1)].Start, word.Start)
			}
		}
	}
	report := map[string]any{"status": "passed", "checkedAt": time.Now().UTC(), "provider": provider.ID(), "track": track.Title, "artist": track.Artist, "album": track.Album, "requestedDurationSeconds": 213, "lines": len(document.Lines), "words": words, "plainCharacters": len([]rune(document.Plain)), "firstStartSeconds": document.Lines[0].Start.Seconds(), "lastStartSeconds": document.Lines[len(document.Lines)-1].Start.Seconds(), "limitations": []string{"Single public provider/track; no account, physical playback or Google lyrics validation."}}
	encoded, err := json.MarshalIndent(report, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	if path := os.Getenv("YTM_LIVE_PROVIDER_REPORT"); path != "" {
		if err := os.WriteFile(path, encoded, 0600); err != nil {
			t.Fatal(err)
		}
	}
	t.Log(string(encoded))
}
