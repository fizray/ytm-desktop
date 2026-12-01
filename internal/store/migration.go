package store

import (
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

const (
	defaultDirName         = "ytmd"
	legacyDirName          = "ytmusic-desktop"
	profileMigrationMarker = ".migrated-from-legacy"
	maxMigrationFileBytes  = 256 << 20
)

var migratableExactFiles = map[string]bool{
	"state.json":                true,
	"features.json":             true,
	"artwork-preferences.json":  true,
	"listening-history.json":    true,
	"search-history.json":       true,
	"scrobble-pending.json":     true,
	"listenbrainz-pending.json": true,
	"listenbrainz-config.json":  true,
	"listenbrainz-queue.json":   true,
}

func isMigratableProfileFile(name string) bool {
	if name == "" || filepath.Base(name) != name || name == "." || name == ".." {
		return false
	}
	if migratableExactFiles[name] {
		return true
	}
	lower := strings.ToLower(name)
	if strings.HasSuffix(lower, ".dpapi") && len(name) > len(".dpapi") {
		return true
	}
	if strings.HasSuffix(lower, ".vault") && len(name) > len(".vault") {
		return true
	}
	return false
}

// migrateLegacyProfile safely copies user profile files from the legacy
// ytmusic-desktop directory into the new ytmd directory on first startup.
// It is atomic per file, idempotent, and never deletes or mutates legacyDir.
func migrateLegacyProfile(legacyDir, targetDir string) (bool, error) {
	if legacyDir == "" || targetDir == "" {
		return false, nil
	}
	cleanLegacy := filepath.Clean(legacyDir)
	cleanTarget := filepath.Clean(targetDir)
	if cleanLegacy == cleanTarget {
		return false, nil
	}
	for _, sentinel := range []string{"state.json", profileMigrationMarker} {
		if _, err := os.Stat(filepath.Join(cleanTarget, sentinel)); err == nil {
			return false, nil
		} else if !errors.Is(err, os.ErrNotExist) {
			return false, err
		}
	}
	legacyInfo, err := os.Lstat(cleanLegacy)
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if !legacyInfo.IsDir() || legacyInfo.Mode()&os.ModeSymlink != 0 {
		return false, nil
	}
	entries, err := os.ReadDir(cleanLegacy)
	if err != nil {
		return false, err
	}
	var names []string
	for _, entry := range entries {
		name := entry.Name()
		if !isMigratableProfileFile(name) {
			continue
		}
		srcPath := filepath.Join(cleanLegacy, name)
		info, err := os.Lstat(srcPath)
		if err != nil {
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			return false, err
		}
		if info.Mode()&os.ModeSymlink != 0 || !info.Mode().IsRegular() {
			continue
		}
		names = append(names, name)
	}
	if len(names) == 0 {
		return false, nil
	}
	// Copy state.json last so an interrupted migration resumes cleanly on next start.
	sort.Slice(names, func(i, j int) bool {
		if names[i] == "state.json" {
			return false
		}
		if names[j] == "state.json" {
			return true
		}
		return names[i] < names[j]
	})
	if err := os.MkdirAll(cleanTarget, 0700); err != nil {
		return false, err
	}
	copied := false
	for _, name := range names {
		dstPath := filepath.Join(cleanTarget, name)
		if _, err := os.Stat(dstPath); err == nil {
			continue
		} else if !errors.Is(err, os.ErrNotExist) {
			return copied, err
		}
		data, err := readBoundedRegularFile(filepath.Join(cleanLegacy, name), maxMigrationFileBytes)
		if err != nil {
			return copied, fmt.Errorf("migrate %s: %w", name, err)
		}
		if err := atomicStoreFile(dstPath, data); err != nil {
			return copied, fmt.Errorf("migrate %s: %w", name, err)
		}
		copied = true
	}
	if err := atomicStoreFile(filepath.Join(cleanTarget, profileMigrationMarker), []byte("migrated-from="+legacyDirName+"\n")); err != nil {
		return copied, err
	}
	if err := syncStoreDirectory(cleanTarget); err != nil {
		return copied, err
	}
	return copied, nil
}

func readBoundedRegularFile(path string, maxBytes int64) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, errors.New("not a regular file")
	}
	if info.Size() > maxBytes {
		return nil, errors.New("profile file exceeds migration size limit")
	}
	data, err := io.ReadAll(io.LimitReader(f, maxBytes+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > maxBytes {
		return nil, errors.New("profile file exceeds migration size limit")
	}
	return data, nil
}
