package auth

import (
	"errors"
	"path/filepath"
	"strings"
)

// Login profiles must be a direct, app-owned temporary child of the selected data directory.
func ValidateProfile(base, profile string) error {
	if base == "" || profile == "" {
		return errors.New("Direktori login aplikasi diperlukan")
	}
	root, err := filepath.Abs(base)
	if err != nil {
		return err
	}
	target, err := filepath.Abs(profile)
	if err != nil {
		return err
	}
	relative, err := filepath.Rel(root, target)
	if err != nil || filepath.Dir(relative) != "." || !strings.HasPrefix(filepath.Base(relative), "login-") {
		return errors.New("Profil login harus berada di direktori sementara milik aplikasi")
	}
	return nil
}
