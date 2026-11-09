//go:build !windows

package store

import (
	"os"
	"path/filepath"
)

func durableRename(from, to string) error {
	if err := os.Rename(from, to); err != nil {
		return err
	}
	return syncStoreDirectory(filepath.Dir(to))
}

func syncStoreDirectory(dir string) error {
	f, err := os.Open(dir)
	if err != nil {
		return err
	}
	defer f.Close()
	return f.Sync()
}

func removeStoreFile(path string) error {
	if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
		return err
	}
	return syncStoreDirectory(filepath.Dir(path))
}
