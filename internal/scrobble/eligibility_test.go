package scrobble

import "testing"

func TestEligibleWithPolicy(t *testing.T) {
	p := Policy{MinTrackSeconds: 30, MinListenedSeconds: 45, MinPercent: 60}
	if EligibleWithPolicy(200, 100, p) {
		t.Fatal("percent/minimum threshold should reject")
	}
	if !EligibleWithPolicy(200, 130, p) {
		t.Fatal("expected configured scrobble threshold to accept")
	}
	if Eligible(120, 60) != true {
		t.Fatal("default half-track behavior changed")
	}
}
