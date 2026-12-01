package music

import (
	"path/filepath"
	"testing"
)

func TestCacheClearDefersPinnedDeletionUntilLastRelease(t *testing.T) {
	c, err := NewDiskCache(t.TempDir(), 2<<20)
	if err != nil {
		t.Fatal(err)
	}
	if err = c.Put("active", 0, []byte("active bytes")); err != nil {
		t.Fatal(err)
	}
	if err = c.Put("idle", 0, []byte("idle bytes")); err != nil {
		t.Fatal(err)
	}
	first, second := c.Pin("active"), c.Pin("active")
	if err = c.Clear(); err != nil {
		t.Fatal(err)
	}
	if _, ok := c.Get("active", 0, 12); !ok {
		t.Fatal("Clear removed an active rendition")
	}
	if _, ok := c.Get("idle", 0, 10); ok {
		t.Fatal("Clear retained idle data")
	}
	first()
	first()
	if _, ok := c.Get("active", 0, 12); !ok {
		t.Fatal("repeated release removed data pinned by another reader")
	}
	second()
	used, _, err := c.Usage()
	if err != nil || used != 0 {
		t.Fatalf("deferred clear left %d bytes: %v", used, err)
	}
}

func TestCachePayloadAtLimitSurvivesMetadataAndReopen(t *testing.T) {
	root := t.TempDir()
	c, err := NewDiskCache(root, cacheChunkSize)
	if err != nil {
		t.Fatal(err)
	}
	data := make([]byte, cacheChunkSize)
	item := CachedRendition{ID: "track", Title: "Title", Artist: "Artist", Itag: 251}
	if err = c.PutRendition("track", 0, data, item, cacheChunkSize); err != nil {
		t.Fatal(err)
	}
	c, err = NewDiskCache(root, cacheChunkSize)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := c.Get("track", 0, len(data)); !ok {
		t.Fatal("metadata evicted a payload that exactly fits the limit")
	}
	items, err := c.Items()
	if err != nil || len(items) != 1 || !items[0].Complete {
		t.Fatalf("complete rendition lost: %+v %v", items, err)
	}
	used, limit, err := c.Usage()
	if err != nil || used != limit {
		t.Fatalf("usage must report payload bytes: %d/%d %v", used, limit, err)
	}
}

func TestDiskCacheStoresOnlyCompleteRangeAndEnforcesLimit(t *testing.T) {
	c, err := NewDiskCache(filepath.Join(t.TempDir(), "cache"), 1<<20)
	if err != nil {
		t.Fatal(err)
	}
	if err = c.Put("stream", 0, []byte("complete")); err != nil {
		t.Fatal(err)
	}
	if b, ok := c.Get("stream", 0, len("complete")); !ok || string(b) != "complete" {
		t.Fatalf("cache miss: %q %v", b, ok)
	}
	if b, ok := c.Get("stream", 0, len("complete")+1); ok || b != nil {
		t.Fatal("accepted partial length mismatch")
	}
	for i := 0; i < 2; i++ {
		if err = c.Put(string(rune('a'+i)), int64(i)<<20, make([]byte, 700<<10)); err != nil {
			t.Fatal(err)
		}
	}
	used, limit, err := c.Usage()
	if err != nil {
		t.Fatal(err)
	}
	if used > limit {
		t.Fatalf("cache over limit: %d > %d", used, limit)
	}
	if err = c.Clear(); err != nil {
		t.Fatal(err)
	}
	used, _, err = c.Usage()
	if err != nil || used != 0 {
		t.Fatalf("clear left %d bytes, err=%v", used, err)
	}
}

func TestDiskCachePinsActiveRenditionAndDoesNotGrowPastCap(t *testing.T) {
	c, e := NewDiskCache(filepath.Join(t.TempDir(), "pinned"), 1<<20)
	if e != nil {
		t.Fatal(e)
	}
	a := make([]byte, 700<<10)
	if e = c.Put("active", 0, a); e != nil {
		t.Fatal(e)
	}
	release := c.Pin("active")
	defer release()
	if e = c.Put("other", 0, a); e != nil {
		t.Fatal(e)
	}
	used, limit, e := c.Usage()
	if e != nil || used > limit {
		t.Fatalf("unbounded cache: %d/%d %v", used, limit, e)
	}
	if _, ok := c.Get("active", 0, len(a)); !ok {
		t.Fatal("evicted active rendition")
	}
	if _, ok := c.Get("other", 0, len(a)); ok {
		t.Fatal("kept new chunk after pinned data filled cache")
	}
}
