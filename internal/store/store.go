package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"ytmusic-desktop/internal/model"
)

type Store struct {
	Dir         string
	mu          sync.Mutex
	restoreHook func(boundary, name string) error
}

var userConfigDir = os.UserConfigDir

func New(dir string) (*Store, error) {
	useDefault := dir == ""
	var legacyDir string
	if useDefault {
		base, err := userConfigDir()
		if err != nil {
			return nil, err
		}
		dir = filepath.Join(base, defaultDirName)
		legacyDir = filepath.Join(base, legacyDirName)
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	if useDefault {
		if _, err := migrateLegacyProfile(legacyDir, dir); err != nil {
			return nil, err
		}
	}
	s := &Store{Dir: dir}
	if err := s.recoverBackupRestore(); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Store) Read(name string, dest any) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.rejectPendingBackupRestore(); err != nil {
		return err
	}
	b, err := os.ReadFile(filepath.Join(s.Dir, name))
	if err != nil {
		return err
	}
	return json.Unmarshal(b, dest)
}

func (s *Store) Write(name string, value any) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.rejectPendingBackupRestore(); err != nil {
		return err
	}
	b, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return err
	}
	return s.atomicWrite(name, b)
}

func (s *Store) WriteBatch(values map[string]any) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if isBackupRestoreBatch(values) {
		return s.writeBackupRestoreBatch(values)
	}
	if err := s.rejectPendingBackupRestore(); err != nil {
		return err
	}
	old := make(map[string][]byte, len(values))
	missing := map[string]bool{}
	for name := range values {
		if filepath.Base(name) != name || name == "." || name == ".." {
			return errors.New("invalid store filename")
		}
		b, err := os.ReadFile(filepath.Join(s.Dir, name))
		if errors.Is(err, os.ErrNotExist) {
			missing[name] = true
		} else if err != nil {
			return err
		} else {
			old[name] = b
		}
	}
	written := []string{}
	rollback := func() error {
		var first error
		for i := len(written) - 1; i >= 0; i-- {
			name := written[i]
			var err error
			if missing[name] {
				err = os.Remove(filepath.Join(s.Dir, name))
				if errors.Is(err, os.ErrNotExist) {
					err = nil
				}
			} else {
				err = s.atomicWrite(name, old[name])
			}
			if err != nil && first == nil {
				first = err
			}
		}
		return first
	}
	for name, value := range values {
		b, err := json.MarshalIndent(value, "", "  ")
		if err == nil {
			err = s.atomicWrite(name, b)
		}
		if err != nil {
			if rollbackErr := rollback(); rollbackErr != nil {
				return errors.Join(err, rollbackErr)
			}
			return err
		}
		written = append(written, name)
	}
	return nil
}

func (s *Store) atomicWrite(name string, b []byte) error {
	f, err := os.CreateTemp(s.Dir, ".write-*")
	if err != nil {
		return err
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	if err = f.Chmod(0600); err != nil {
		f.Close()
		return err
	}
	if _, err = f.Write(b); err != nil {
		f.Close()
		return err
	}
	if err = f.Sync(); err != nil {
		f.Close()
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return durableRename(tmp, filepath.Join(s.Dir, name))
}

func (s *Store) State() (model.State, error) {
	v := model.DefaultState()
	err := s.Read("state.json", &v)
	if errors.Is(err, os.ErrNotExist) {
		return v, nil
	}
	if err != nil {
		return v, err
	}
	return v, ValidateState(v)
}

func ValidateState(s model.State) error {
	if s.Repeat != "" && s.Repeat != "off" && s.Repeat != "all" && s.Repeat != "one" {
		return errors.New("Mode repeat tidak valid")
	}
	if len(s.Queue) > 5000 || s.Index < -1 || s.Index >= len(s.Queue) || s.Position < 0 || s.Volume < 0 || s.Volume > 1 {
		return errors.New("Keadaan queue tidak valid")
	}
	if len(s.Queue) > 0 && s.Index == -1 {
		return errors.New("Queue harus memiliki lagu aktif")
	}
	if s.Quality != "highest" && s.Quality != "balanced" {
		return errors.New("Pilihan kualitas tidak valid")
	}
	for _, item := range s.Queue {
		if item.ID == "" || item.Kind != "song" {
			return errors.New("Queue hanya menerima lagu")
		}
	}
	return nil
}
