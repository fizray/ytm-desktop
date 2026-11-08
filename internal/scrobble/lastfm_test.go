package scrobble

import (
	"net/url"
	"testing"
)

func TestEligibility(t *testing.T) {
	cases := []struct {
		duration int
		listened float64
		want     bool
	}{{30, 100, false}, {31, 15, false}, {31, 15.5, true}, {200, 99, false}, {200, 100, true}, {900, 239, false}, {900, 240, true}}
	for _, c := range cases {
		if got := Eligible(c.duration, c.listened); got != c.want {
			t.Errorf("duration %d listened %f: %v", c.duration, c.listened, got)
		}
	}
}
func TestSignatureCanonicalization(t *testing.T) {
	a := url.Values{"method": {"auth.getToken"}, "api_key": {"key"}}
	b := url.Values{"api_key": {"key"}, "method": {"auth.getToken"}, "format": {"json"}, "api_sig": {"ignored"}}
	if Signature(a, "secret") != Signature(b, "secret") {
		t.Fatal("signature depended on ordering or unsigned format")
	}
	b.Set("method", "auth.getSession")
	if Signature(a, "secret") == Signature(b, "secret") {
		t.Fatal("method not signed")
	}
}
