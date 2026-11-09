package store

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
)

const backupJournalName = ".backup-restore-journal.json"
const backupJournalMaxBytes = 256 << 20

var backupRestoreFiles = []string{"state.json", "features.json", "listening-history.json", "artwork-preferences.json", "search-history.json"}
var errSimulatedRestoreCrash = errors.New("simulated restore interruption")

type backupJournal struct {
	Version int              `json:"version"`
	Phase   string           `json:"phase"`
	Files   []backupFileStep `json:"files"`
}

type backupFileStep struct {
	Name      string `json:"name"`
	OldExists bool   `json:"oldExists"`
	Old       []byte `json:"old,omitempty"`
	New       []byte `json:"new,omitempty"`
}

func atomicStoreFile(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".restore-*.tmp")
	if err != nil {
		return err
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	if err = f.Chmod(0600); err != nil {
		_ = f.Close()
		return err
	}
	if _, err = f.Write(data); err != nil {
		_ = f.Close()
		return err
	}
	if err = f.Sync(); err != nil {
		_ = f.Close()
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return durableRename(tmp, path)
}

func isBackupRestoreBatch(values map[string]any) bool {
	if len(values) != 4 {
		return false
	}
	for _, name := range []string{"state.json", "features.json", "artwork-preferences.json", "search-history.json"} {
		if _, ok := values[name]; !ok {
			return false
		}
	}
	return true
}

func (s *Store) writeBackupRestoreBatch(values map[string]any) error {
	if existing, err := readBackupJournal(s.Dir); err == nil {
		if existing.Phase == "prepared" && backupValuesMatchOld(values, existing) {
			return recoverBackupJournal(s.Dir)
		}
		return errors.New("backup restore recovery is pending")
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	journal := backupJournal{Version: 1, Phase: "prepared", Files: make([]backupFileStep, 0, len(backupRestoreFiles))}
	newValues := make(map[string][]byte, len(values))
	for name, value := range values {
		b, err := json.MarshalIndent(value, "", "  ")
		if err != nil {
			return err
		}
		newValues[name] = b
	}
	allSame := true
	for _, name := range backupRestoreFiles {
		step := backupFileStep{Name: name, New: newValues[name]}
		old, err := os.ReadFile(filepath.Join(s.Dir, name))
		if errors.Is(err, os.ErrNotExist) {
			step.OldExists = false
		} else if err != nil {
			return err
		} else {
			step.OldExists, step.Old = true, old
		}
		if len(step.New) == 0 && name == "listening-history.json" {
			step.New = step.Old
			if !step.OldExists {
				step.New = []byte(`{"version":1,"events":[]}`)
			}
		}
		if name != "listening-history.json" && !jsonEqual(step.Old, step.New) {
			allSame = false
		}
		journal.Files = append(journal.Files, step)
	}
	if allSame {
		return nil
	}
	encoded, err := json.Marshal(journal)
	if err != nil {
		return err
	}
	if len(encoded) > backupJournalMaxBytes {
		return errors.New("backup restore journal exceeds size limit")
	}
	if len(encoded) > backupJournalMaxBytes {
		return errors.New("backup restore journal exceeds size limit")
	}
	if err = s.atomicWrite(backupJournalName, encoded); err != nil {
		return err
	}
	for _, name := range []string{"state.json", "features.json", "artwork-preferences.json", "search-history.json"} {
		if err = s.atomicWrite(name, newValues[name]); err != nil {
			if rollbackErr := recoverBackupJournal(s.Dir); rollbackErr != nil {
				return errors.Join(err, rollbackErr)
			}
			return err
		}
		if s.restoreHook != nil {
			if hookErr := s.restoreHook("replace", name); hookErr != nil {
				if errors.Is(hookErr, errSimulatedRestoreCrash) {
					return hookErr
				}
				if rollbackErr := recoverBackupJournal(s.Dir); rollbackErr != nil {
					return errors.Join(hookErr, rollbackErr)
				}
				return hookErr
			}
		}
	}
	return nil
}

func backupValuesMatchOld(values map[string]any, journal backupJournal) bool {
	old := make(map[string][]byte, len(journal.Files))
	for _, file := range journal.Files {
		old[file.Name] = file.Old
	}
	for name, value := range values {
		current, err := json.MarshalIndent(value, "", "  ")
		if err != nil || !jsonEqual(old[name], current) {
			return false
		}
	}
	return true
}

func jsonEqual(a, b []byte) bool {
	if len(a) == 0 || len(b) == 0 {
		return len(a) == len(b)
	}
	var left, right any
	if json.Unmarshal(a, &left) != nil || json.Unmarshal(b, &right) != nil {
		return bytes.Equal(a, b)
	}
	l, _ := json.Marshal(left)
	r, _ := json.Marshal(right)
	return bytes.Equal(l, r)
}

func (s *Store) rejectPendingBackupRestore() error {
	_, err := os.Stat(filepath.Join(s.Dir, backupJournalName))
	if err == nil {
		return errors.New("backup restore is being recovered")
	}
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

func (s *Store) recoverBackupRestore() error { return recoverBackupJournal(s.Dir) }

func readBackupJournal(dir string) (backupJournal, error) {
	path := filepath.Join(dir, backupJournalName)
	info, err := os.Stat(path)
	if err != nil {
		return backupJournal{}, err
	}
	if info.Size() <= 0 || info.Size() > backupJournalMaxBytes {
		return backupJournal{}, errors.New("backup restore journal has invalid size")
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return backupJournal{}, err
	}
	var journal backupJournal
	if err = json.Unmarshal(b, &journal); err != nil {
		return backupJournal{}, fmt.Errorf("decode backup restore journal: %w", err)
	}
	if err = validateBackupJournal(journal); err != nil {
		return backupJournal{}, err
	}
	return journal, nil
}

func validateBackupJournal(j backupJournal) error {
	if j.Version != 1 || (j.Phase != "prepared" && j.Phase != "committed") || len(j.Files) != len(backupRestoreFiles) {
		return errors.New("backup restore journal is invalid")
	}
	want := append([]string(nil), backupRestoreFiles...)
	got := make([]string, 0, len(j.Files))
	for _, file := range j.Files {
		if filepath.Base(file.Name) != file.Name || file.Name == "." || file.Name == ".." || len(file.New) == 0 || !json.Valid(file.New) || file.OldExists && (len(file.Old) == 0 || !json.Valid(file.Old)) {
			return errors.New("backup restore journal contains invalid file data")
		}
		got = append(got, file.Name)
	}
	sort.Strings(want)
	sort.Strings(got)
	for i := range want {
		if want[i] != got[i] {
			return errors.New("backup restore journal targets unexpected files")
		}
	}
	return nil
}

func recoverBackupJournal(dir string) error {
	journal, err := readBackupJournal(dir)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, file := range journal.Files {
		path := filepath.Join(dir, file.Name)
		if journal.Phase == "committed" {
			err = atomicStoreFile(path, file.New)
		} else if file.OldExists {
			err = atomicStoreFile(path, file.Old)
		} else {
			err = removeStoreFile(path)
		}
		if err != nil {
			return fmt.Errorf("recover backup file %s: %w", file.Name, err)
		}
	}
	if err = removeStoreFile(filepath.Join(dir, backupJournalName)); err != nil {
		return fmt.Errorf("remove backup restore journal: %w", err)
	}
	return syncStoreDirectory(dir)
}

func sealBackupJournal(dir, path string, data []byte) error {
	if filepath.Clean(path) != filepath.Join(filepath.Clean(dir), "listening-history.json") {
		return nil
	}
	journal, err := readBackupJournal(dir)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if journal.Phase != "prepared" {
		return errors.New("backup restore journal is not awaiting listening history")
	}
	found := false
	for i := range journal.Files {
		if journal.Files[i].Name == "listening-history.json" {
			journal.Files[i].New = append([]byte(nil), data...)
			found = true
		}
	}
	if !found {
		return errors.New("backup journal omits listening history")
	}
	journal.Phase = "committed"
	encoded, err := json.Marshal(journal)
	if err != nil {
		return err
	}
	if err = atomicStoreFile(filepath.Join(dir, backupJournalName), encoded); err != nil {
		return err
	}
	if err = removeStoreFile(filepath.Join(dir, backupJournalName)); err != nil {
		return err
	}
	return syncStoreDirectory(dir)
}
