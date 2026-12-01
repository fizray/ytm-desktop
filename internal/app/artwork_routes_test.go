package app

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestSignatureConfigurationPreservesOmittedKey(t *testing.T) {
	b, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err = b.Store.SaveSecret("artwork-signature", "fixture-key"); err != nil {
		t.Fatal(err)
	}
	b.Features.SignatureBaseURL = "https://old.example"
	h := b.Handler(nil)
	request := func(body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest("PUT", "/api/artwork/signature", strings.NewReader(body))
		r.Header.Set("X-YTM-Client", "desktop")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	if w := request(`{"baseUrl":"https://new.example"}`); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var key string
	if err = b.Store.LoadSecret("artwork-signature", &key); err != nil || key != "fixture-key" {
		t.Fatal("editing endpoint erased omitted key", err)
	}
	if b.featureSnapshot().SignatureBaseURL != "https://new.example" {
		t.Fatal("endpoint was not updated")
	}
	if w := request(`{"baseUrl":"https://new.example","apiKey":""}`); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if err = b.Store.LoadSecret("artwork-signature", &key); err != nil || key != "" {
		t.Fatal("explicit empty key did not clear credential", err)
	}
}
