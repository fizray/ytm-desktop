package music

import (
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const cacheChunkSize int64 = 1 << 20

type DiskCache struct {
	mu       sync.Mutex
	root     string
	maxBytes int64
	pinned   map[string]int
}

func NewDiskCache(root string, maxBytes int64) (*DiskCache, error) {
	if root == "" || maxBytes < cacheChunkSize {
		return nil, os.ErrInvalid
	}
	if err := os.MkdirAll(root, 0700); err != nil {
		return nil, err
	}
	return &DiskCache{root: root, maxBytes: maxBytes, pinned: map[string]int{}}, nil
}

func (c *DiskCache) Pin(key string) func() {
	key = cacheHash(key)
	c.mu.Lock()
	c.pinned[key]++
	c.mu.Unlock()
	return func() {
		c.mu.Lock()
		if c.pinned[key] <= 1 {
			delete(c.pinned, key)
		} else {
			c.pinned[key]--
		}
		_ = c.evictLocked()
		c.mu.Unlock()
	}
}
func (c *DiskCache) SetLimit(limit int64) error {
	if limit < cacheChunkSize {
		return os.ErrInvalid
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	old := c.maxBytes
	c.maxBytes = limit
	if e := c.evictLocked(); e != nil {
		c.maxBytes = old
		return e
	}
	return nil
}

func cacheHash(key string) string { h := sha256.Sum256([]byte(key)); return hex.EncodeToString(h[:]) }

func (c *DiskCache) chunkPath(key string, offset int64) string {
	h := sha256.Sum256([]byte(key))
	return filepath.Join(c.root, hex.EncodeToString(h[:]), strconv.FormatInt(offset, 10)+".chunk")
}

func (c *DiskCache) Get(key string, offset int64, size int) ([]byte, bool) {
	return c.GetAny(key, offset, size)
}
func (c *DiskCache) GetAny(key string, offset int64, size int) ([]byte, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	p := c.chunkPath(key, offset)
	b, err := os.ReadFile(p)
	if err != nil || size >= 0 && len(b) != size {
		return nil, false
	}
	_ = os.Chtimes(p, time.Now(), time.Now())
	return b, true
}

func (c *DiskCache) Put(key string, offset int64, data []byte) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	p := c.chunkPath(key, offset)
	if err := os.MkdirAll(filepath.Dir(p), 0700); err != nil {
		return err
	}
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, data, 0600); err != nil {
		return err
	}
	if err := os.Rename(tmp, p); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err := c.evictLocked(); err != nil {
		_ = os.Remove(p)
		return err
	}
	return nil
}

func (c *DiskCache) Clear() error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := os.RemoveAll(c.root); err != nil {
		return err
	}
	return os.MkdirAll(c.root, 0700)
}

func (c *DiskCache) Usage() (int64, int64, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	var used int64
	err := filepath.Walk(c.root, func(_ string, i os.FileInfo, e error) error {
		if e != nil {
			return e
		}
		if i.Mode().IsRegular() {
			used += i.Size()
		}
		return nil
	})
	return used, c.maxBytes, err
}

func (c *DiskCache) evictLocked() error {
	type entry struct {
		path string
		size int64
		time time.Time
	}
	var files []entry
	var used int64
	err := filepath.Walk(c.root, func(p string, i os.FileInfo, e error) error {
		if e != nil {
			return e
		}
		if i.Mode().IsRegular() && strings.HasSuffix(p, ".chunk") {
			key := filepath.Base(filepath.Dir(p))
			if c.pinned[key] > 0 {
				used += i.Size()
				return nil
			}
			files = append(files, entry{p, i.Size(), i.ModTime()})
			used += i.Size()
		}
		return nil
	})
	if err != nil {
		return err
	}
	sort.Slice(files, func(i, j int) bool { return files[i].time.Before(files[j].time) })
	for _, f := range files {
		if used <= c.maxBytes {
			break
		}
		if err := os.Remove(f.path); err != nil && !os.IsNotExist(err) {
			return err
		}
		used -= f.size
	}
	return nil
}
