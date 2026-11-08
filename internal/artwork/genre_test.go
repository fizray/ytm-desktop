package artwork

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestMusicBrainzExactArtistTagsAreCached(t *testing.T) {
	calls := 0
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if strings.Contains(r.URL.Path, "?") {
		}
		if r.URL.Path == "/ws/2/artist/" {
			_, _ = w.Write([]byte(`{"artists":[{"id":"mbid","name":"Exact Artist"},{"id":"other","name":"Other"}]}`))
			return
		}
		if r.URL.Path == "/ws/2/artist/mbid" {
			_, _ = w.Write([]byte(`{"genres":[{"name":"rock"}],"tags":[{"name":"alternative","count":9}]}`))
			return
		}
		http.NotFound(w, r)
	}))
	defer s.Close()
	m := NewMusicBrainz()
	m.HTTP = s.Client()
	m.BaseURL = s.URL + "/ws/2"
	m.MinInterval = time.Millisecond
	for n := 0; n < 2; n++ {
		v, e := m.Lookup(context.Background(), "Exact Artist")
		if e != nil || v.Status != "ok" || len(v.Genres) != 2 {
			t.Fatalf("genre lookup: %+v %v", v, e)
		}
	}
	if calls != 2 {
		t.Fatalf("cache missed: got %d network calls", calls)
	}
}
