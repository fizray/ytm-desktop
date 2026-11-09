//go:build windows

package store

import (
	"os"

	"golang.org/x/sys/windows"
)

func durableRename(from, to string) error {
	source, err := windows.UTF16PtrFromString(from)
	if err != nil {
		return err
	}
	destination, err := windows.UTF16PtrFromString(to)
	if err != nil {
		return err
	}
	return windows.MoveFileEx(source, destination, windows.MOVEFILE_REPLACE_EXISTING|windows.MOVEFILE_WRITE_THROUGH)
}

// MoveFileEx with WRITE_THROUGH flushes the rename metadata on supported
// Windows filesystems. Windows exposes no portable unprivileged directory
// fsync contract; replacement durability still depends on the filesystem and
// storage device honoring its flush requests.
func syncStoreDirectory(string) error { return nil }

func removeStoreFile(path string) error {
	if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}
