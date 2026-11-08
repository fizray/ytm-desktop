package app

import (
	"testing"
	"ytmusic-desktop/internal/music"
)

func TestImageCacheHostAllowlistAndDiskReuse(t *testing.T) {
	for _, host := range []string{"i.ytimg.com", "lh3.googleusercontent.com", "yt3.ggpht.com"} {
		if !imageHostAllowed(host) {
			t.Fatalf("denied %s", host)
		}
	}
	for _, host := range []string{"evilgoogleusercontent.com", "googleusercontent.com.evil.test", "localhost"} {
		if imageHostAllowed(host) {
			t.Fatalf("allowed %s", host)
		}
	}
	c, e := music.NewDiskCache(t.TempDir(), 1<<20)
	if e != nil {
		t.Fatal(e)
	}
	data := []byte("image bytes")
	if e = c.Put("https://i.ytimg.com/a", 0, data); e != nil {
		t.Fatal(e)
	}
	got, ok := c.GetAny("https://i.ytimg.com/a", 0, -1)
	if !ok || string(got) != string(data) {
		t.Fatal("disk image cache miss")
	}
}
