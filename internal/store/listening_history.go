package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const ListeningHistoryVersion = 1

type ListeningEvent struct {
	SessionID       string    `json:"sessionId"`
	TrackID         string    `json:"trackId"`
	Title           string    `json:"title"`
	Artist          string    `json:"artist"`
	Album           string    `json:"album,omitempty"`
	StartedAt       time.Time `json:"startedAt"`
	DurationSeconds int64     `json:"durationSeconds"`
}

type ListeningHistory struct {
	Version int              `json:"version"`
	Events  []ListeningEvent `json:"events"`
}
type ListeningHistoryStore struct {
	mu   sync.Mutex
	path string
	data ListeningHistory
}

func OpenListeningHistory(path string) (*ListeningHistoryStore, error) {
	if path == "" {
		return nil, errors.New("history path required")
	}
	s := &ListeningHistoryStore{path: path, data: ListeningHistory{Version: ListeningHistoryVersion, Events: []ListeningEvent{}}}
	b, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return s, nil
	}
	if err != nil {
		return nil, err
	}
	if err = json.Unmarshal(b, &s.data); err != nil {
		return nil, err
	}
	if err = validateHistory(s.data); err != nil {
		return nil, err
	}
	return s, nil
}

func validateHistory(h ListeningHistory) error {
	if h.Version != ListeningHistoryVersion {
		return errors.New("unsupported listening history version")
	}
	if len(h.Events) > 1_000_000 {
		return errors.New("listening history too large")
	}
	sessions := make(map[string]struct{}, len(h.Events))
	for _, e := range h.Events {
		if e.SessionID == "" || e.TrackID == "" || e.StartedAt.IsZero() || e.DurationSeconds < 0 {
			return errors.New("invalid listening event")
		}
		if _, exists := sessions[e.SessionID]; exists {
			return errors.New("duplicate listening session ID")
		}
		sessions[e.SessionID] = struct{}{}
	}
	return nil
}

func (s *ListeningHistoryStore) Record(e ListeningEvent) error {
	if e.SessionID == "" || e.TrackID == "" || e.StartedAt.IsZero() || e.DurationSeconds < 0 {
		return errors.New("invalid listening event")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	previous := s.data
	next := s.data
	next.Events = append([]ListeningEvent(nil), s.data.Events...)
	updated := false
	for i := range next.Events {
		if next.Events[i].SessionID == e.SessionID {
			if next.Events[i].TrackID != e.TrackID || !next.Events[i].StartedAt.Equal(e.StartedAt) {
				return errors.New("listening session identity changed")
			}
			if next.Events[i].DurationSeconds > e.DurationSeconds {
				return nil
			}
			next.Events[i] = e
			updated = true
			break
		}
	}
	if !updated {
		next.Events = append(next.Events, e)
	}
	s.data = next
	if err := s.saveLocked(); err != nil {
		s.data = previous
		return err
	}
	return nil
}

func (s *ListeningHistoryStore) Snapshot() ListeningHistory {
	s.mu.Lock()
	defer s.mu.Unlock()
	v := s.data
	v.Events = append([]ListeningEvent(nil), v.Events...)
	return v
}

func (s *ListeningHistoryStore) Export() ([]byte, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return json.MarshalIndent(s.data, "", "  ")
}

func (s *ListeningHistoryStore) Import(b []byte) error {
	var next ListeningHistory
	if err := json.Unmarshal(b, &next); err != nil {
		return err
	}
	if err := validateHistory(next); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	old := s.data
	s.data = next
	if err := s.saveLocked(); err != nil {
		s.data = old
		return err
	}
	data, err := json.Marshal(s.data)
	if err != nil {
		s.data = old
		return err
	}
	if err = sealBackupJournal(filepath.Dir(s.path), s.path, data); err != nil {
		s.data = old
		if recoveryErr := recoverBackupJournal(filepath.Dir(s.path)); recoveryErr != nil {
			return errors.Join(err, recoveryErr)
		}
		return err
	}
	return nil
}

func (s *ListeningHistoryStore) saveLocked() error {
	if err := os.MkdirAll(filepath.Dir(s.path), 0700); err != nil {
		return err
	}
	b, err := json.Marshal(s.data)
	if err != nil {
		return err
	}
	return atomicStoreFile(s.path, b)
}
