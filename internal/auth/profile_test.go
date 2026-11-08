package auth

import (
	"path/filepath"
	"testing"
)

func TestLoginProfileIsBoundedToApplication(t *testing.T) {
	base := t.TempDir()
	if err := ValidateProfile(base, filepath.Join(base, "login-test")); err != nil {
		t.Fatal(err)
	}
	for _, target := range []string{base, filepath.Dir(base), filepath.Join(base, "webview"), filepath.Join(base, "nested", "login-test"), filepath.Join(base, "..", "login-other")} {
		if ValidateProfile(base, target) == nil {
			t.Errorf("accepted protected/outside profile: %s", target)
		}
	}
}
