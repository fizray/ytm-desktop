package lyrics

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"ytmusic-desktop/internal/store"
)

func TestLibreTranslateContractAndCache(t *testing.T) {
	s, e := store.New(t.TempDir())
	if e != nil {
		t.Fatal(e)
	}
	tr := NewTranslator(s)
	if e = tr.SetKey("fixture-api-key"); e != nil {
		t.Fatal(e)
	}
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path != "/translate" {
			t.Errorf("bad path %s", r.URL.Path)
		}
		var v map[string]string
		if json.NewDecoder(r.Body).Decode(&v) != nil {
			t.Fatal("invalid request")
		}
		if v["target"] != "id" || v["source"] != "auto" || v["api_key"] != "fixture-api-key" {
			t.Errorf("bad translate payload: %#v", v)
		}
		_, _ = w.Write([]byte(`{"translatedText":"halo"}`))
	}))
	defer server.Close()
	for i := 0; i < 2; i++ {
		out, e := tr.Translate(context.Background(), server.URL, "id", "hello")
		if e != nil || out != "halo" {
			t.Fatalf("translate: %q %v", out, e)
		}
	}
	if calls != 1 {
		t.Fatalf("cache missed: calls=%d", calls)
	}
}
