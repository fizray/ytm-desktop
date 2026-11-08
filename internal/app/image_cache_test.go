package app

import (
	"net/http"
	"net/url"
	"testing"
	"ytmusic-desktop/internal/music"
)

func TestImageCacheHostAllowlistAndDiskReuse(t *testing.T) {
	for _, host := range []string{"i.ytimg.com", "lh3.googleusercontent.com", "yt3.ggpht.com", "is1-ssl.mzstatic.com"} {
		if !imageHostAllowed(host) {
			t.Fatalf("denied %s", host)
		}
	}
	for _, host := range []string{"evilgoogleusercontent.com", "googleusercontent.com.evil.test", "is1-mzstatic.com.evil.test", "localhost"} {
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

func TestImageRedirectRechecksAllowlist(t *testing.T) {
	check := imageClient().CheckRedirect
	bad, _ := url.Parse("https://attacker.example/img")
	if e := check(&http.Request{URL: bad}, []*http.Request{{}}); e == nil {
		t.Fatal("redirect escaped host allowlist")
	}
	good, _ := url.Parse("https://i.ytimg.com/img")
	if e := check(&http.Request{URL: good}, []*http.Request{{}}); e != nil {
		t.Fatalf("allowed image redirect rejected: %v", e)
	}
	apple, _ := url.Parse("https://is1-ssl.mzstatic.com/image/thumb/a.jpg")
	if e := check(&http.Request{URL: apple}, []*http.Request{{}}); e != nil {
		t.Fatalf("Apple artwork redirect rejected: %v", e)
	}
}
