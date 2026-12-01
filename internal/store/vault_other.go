//go:build !windows

package store

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
)

// Non-Windows local vault stub for Linux/macOS CI and unit tests only.
// Windows builds compile vault_windows.go (Win32 DPAPI) unchanged.
var nonWindowsVaultKey = sha256.Sum256([]byte("ytmd-non-windows-test-vault-stub-v1"))

func sealNonWindows(plain []byte) ([]byte, error) {
	block, err := aes.NewCipher(nonWindowsVaultKey[:])
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	return gcm.Seal(nonce, nonce, plain, nil), nil
}

func openNonWindows(sealed []byte) ([]byte, error) {
	block, err := aes.NewCipher(nonWindowsVaultKey[:])
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(sealed) < gcm.NonceSize() {
		return nil, errors.New("corrupt vault payload")
	}
	nonce := sealed[:gcm.NonceSize()]
	ciphertext := sealed[gcm.NonceSize():]
	return gcm.Open(nil, nonce, ciphertext, nil)
}

func (s *Store) SaveSecret(name string, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	b, err = sealNonWindows(b)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.atomicWrite(name+".dpapi", b)
}

func (s *Store) LoadSecret(name string, v any) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, err := os.ReadFile(filepath.Join(s.Dir, name+".dpapi"))
	if err != nil {
		return err
	}
	if len(b) == 0 {
		return os.ErrInvalid
	}
	b, err = openNonWindows(b)
	if err != nil {
		return err
	}
	return json.Unmarshal(b, v)
}

func (s *Store) DeleteSecret(name string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	err := os.Remove(filepath.Join(s.Dir, name+".dpapi"))
	if os.IsNotExist(err) {
		return nil
	}
	return err
}
