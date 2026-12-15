// Package store keeps the app's state in one JSON file under the user's config dir.
package store

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
)

type Store struct {
	mu    sync.RWMutex
	dir   string
	path  string
	state State
}

func Open(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, fmt.Errorf("create data dir: %w", err)
	}
	s := &Store{dir: dir, path: filepath.Join(dir, "state.json")}
	s.state.Settings = DefaultSettings()
	raw, err := os.ReadFile(s.path)
	switch {
	case errors.Is(err, os.ErrNotExist):
		return s, s.flushLocked()
	case err != nil:
		return nil, fmt.Errorf("read state: %w", err)
	}
	if err := json.Unmarshal(raw, &s.state); err != nil {
		// Keep the broken file for inspection and start fresh.
		_ = os.Rename(s.path, s.path+".corrupt")
		s.state = State{Settings: DefaultSettings()}
		return s, s.flushLocked()
	}
	s.normalize()
	return s, nil
}

func (s *Store) Dir() string { return s.dir }

// SourceDir is where copied or downloaded proto files of one source live.
func (s *Store) SourceDir(id string) string { return filepath.Join(s.dir, "sources", id) }

func (s *Store) normalize() {
	d := DefaultSettings()
	if s.state.Settings.DefaultTimeoutMs <= 0 {
		s.state.Settings.DefaultTimeoutMs = d.DefaultTimeoutMs
	}
	if s.state.Settings.HistoryLimit <= 0 {
		s.state.Settings.HistoryLimit = d.HistoryLimit
	}
	if s.state.Settings.MaxMessageMB <= 0 {
		s.state.Settings.MaxMessageMB = d.MaxMessageMB
	}
}

// Snapshot returns a deep copy of the state.
func (s *Store) Snapshot() State {
	s.mu.RLock()
	defer s.mu.RUnlock()
	raw, _ := json.Marshal(s.state)
	var out State
	_ = json.Unmarshal(raw, &out)
	return out
}

// Update applies fn to the state and persists it atomically.
func (s *Store) Update(fn func(*State) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := fn(&s.state); err != nil {
		return err
	}
	return s.flushLocked()
}

func (s *Store) flushLocked() error {
	raw, err := json.MarshalIndent(s.state, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, s.path)
}

func (s *Store) Source(id string) (Source, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, src := range s.state.Sources {
		if src.ID == id {
			return src, true
		}
	}
	return Source{}, false
}

func (s *Store) Server(id string) (Server, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, srv := range s.state.Servers {
		if srv.ID == id {
			return srv, true
		}
	}
	return Server{}, false
}

func (s *Store) Settings() Settings {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.state.Settings
}

func (s *Store) Environment(id string) (Environment, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, env := range s.state.Environments {
		if env.ID == id {
			return env, true
		}
	}
	return Environment{}, false
}
