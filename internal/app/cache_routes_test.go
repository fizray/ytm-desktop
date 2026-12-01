package app

import (
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"ytmusic-desktop/internal/music"
)

func TestCacheListingMetadataAndNamespaceClear(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	cache, err := music.NewDiskCache(t.TempDir(), 2<<20)
	if err != nil {
		t.Fatal(err)
	}
	b.Resolver.SetDiskCache(cache)
	if err = cache.PutRendition("video|251|10|audio/webm", 0, []byte("partial"), music.CachedRendition{ID: "video", Itag: 251, Title: "Song", Artist: "Artist"}, 100); err != nil {
		t.Fatal(err)
	}
	if err = b.ImageCache.Put("image", 0, []byte("image bytes")); err != nil {
		t.Fatal(err)
	}
	h := b.Handler(nil)
	request := func(method, path string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, nil)
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	w := request("GET", "/api/cache/items")
	var body struct {
		Items []music.CachedRendition `json:"items"`
	}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &body) != nil || len(body.Items) != 1 {
		t.Fatalf("listing response %d %s", w.Code, w.Body.String())
	}
	item := body.Items[0]
	if item.ID != "video" || item.Title != "Song" || item.Artist != "Artist" || item.Bytes != 7 || item.Complete {
		t.Fatalf("inaccurate cached rendition: %+v", item)
	}
	w = request("DELETE", "/api/cache?namespace=images")
	if w.Code != 200 {
		t.Fatalf("clear images: %d %s", w.Code, w.Body.String())
	}
	items, err := b.Resolver.DiskCacheItems()
	if err != nil || len(items) != 1 {
		t.Fatalf("image clear affected audio metadata: %+v %v", items, err)
	}
	w = request("DELETE", "/api/cache?namespace=invalid")
	if w.Code != 400 || !strings.Contains(w.Body.String(), "cache namespace") {
		t.Fatalf("invalid namespace accepted: %d", w.Code)
	}
	release := cache.Pin("video|251|10|audio/webm")
	defer release()
	if w := request("DELETE", "/api/cache?namespace=audio"); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	items, err = b.Resolver.DiskCacheItems()
	if err != nil || len(items) != 1 {
		t.Fatalf("API clear removed pinned rendition: %+v %v", items, err)
	}
	release()
	items, err = b.Resolver.DiskCacheItems()
	if err != nil || len(items) != 0 {
		t.Fatalf("deferred API clear not completed: %+v %v", items, err)
	}
}
