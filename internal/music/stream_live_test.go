package music

import (
	"context"
	"os"
	"testing"
	"time"
)

// Explicit public-network check. Does not load the user's store or credentials.
func TestLiveResolvedStreamIncludesMiddleAndTail(t *testing.T) {
	if os.Getenv("YTM_LIVE_PROBE") != "1" {
		t.Skip("explicit anonymous network check")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	r := NewResolver(New())
	info, err := r.Resolve(ctx, "ZVgHPSyEIqk", "highest")
	if err != nil {
		t.Fatal(err)
	}
	token := info.URL[len("/api/audio/"):]
	r.mu.Lock()
	s := r.streams[token]
	r.mu.Unlock()
	for _, offset := range []int64{0, 1 << 20, s.length - 1024} {
		end := min(offset+1023, s.length-1)
		data, err := r.readChunk(ctx, s, offset, end)
		if err != nil || len(data) != int(end-offset+1) {
			t.Fatalf("offset=%d bytes=%d error=%v", offset, len(data), err)
		}
	}
	t.Logf("first/middle/tail passed; mime=%s bitrate=%d duration=%.0f", info.Mime, info.Bitrate, info.Duration)
}
