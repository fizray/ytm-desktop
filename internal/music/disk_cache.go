package music

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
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
	mu           sync.Mutex
	root         string
	maxBytes     int64
	pinned       map[string]int
	clearPending map[string]bool
	items        map[string]CachedRendition
}

type CachedRendition struct {
	ID       string `json:"id"`
	Itag     int    `json:"itag"`
	Title    string `json:"title"`
	Artist   string `json:"artist"`
	Bytes    int64  `json:"bytes"`
	Length   int64  `json:"length"`
	Complete bool   `json:"complete"`
}

func NewDiskCache(root string, maxBytes int64) (*DiskCache, error) {
	if root == "" || maxBytes < cacheChunkSize {
		return nil, os.ErrInvalid
	}
	if err := os.MkdirAll(root, 0700); err != nil {
		return nil, err
	}
	c := &DiskCache{root: root, maxBytes: maxBytes, pinned: map[string]int{}, clearPending: map[string]bool{}, items: map[string]CachedRendition{}}
	if b, err := os.ReadFile(filepath.Join(root, "index.json")); err == nil {
		if err := json.Unmarshal(b, &c.items); err != nil {
			return nil, err
		}
		if c.items == nil {
			c.items = map[string]CachedRendition{}
		}
	} else if !os.IsNotExist(err) {
		return nil, err
	}
	return c, nil
}

func (c *DiskCache) Pin(key string) func() {
	key = cacheHash(key)
	c.mu.Lock()
	c.pinned[key]++
	c.mu.Unlock()
	var once sync.Once
	return func() {
		once.Do(func() {
			c.mu.Lock()
			if c.pinned[key] <= 1 {
				delete(c.pinned, key)
				if c.clearPending[key] {
					if os.RemoveAll(filepath.Join(c.root, key)) == nil {
						delete(c.clearPending, key)
						delete(c.items, key)
					}
				}
			} else {
				c.pinned[key]--
			}
			_ = c.evictLocked()
			c.mu.Unlock()
		})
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
	return c.put(key, offset, data, nil)
}

func (c *DiskCache) PutRendition(key string, offset int64, data []byte, item CachedRendition, total int64) error {
	item.Bytes = 0
	item.Length = total
	item.Complete = false
	if err := c.put(key, offset, data, &item); err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	cacheID := cacheHash(key)
	c.items[cacheID] = item
	if err := c.saveIndexLocked(); err != nil {
		return err
	}
	return c.evictLocked()
}

func (c *DiskCache) put(key string, offset int64, data []byte, item *CachedRendition) error {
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
	if item != nil {
		c.items[cacheHash(key)] = *item
		return c.saveIndexLocked()
	}
	return nil
}

func (c *DiskCache) Items() ([]CachedRendition, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	out := make([]CachedRendition, 0, len(c.items))
	for hash, item := range c.items {
		files, err := os.ReadDir(filepath.Join(c.root, hash))
		if os.IsNotExist(err) {
			delete(c.items, hash)
			continue
		}
		if err != nil {
			return nil, err
		}
		var bytes int64
		complete := item.ID != "" && item.Length > 0
		offsets := map[int64]int64{}
		for _, f := range files {
			if f.IsDir() || filepath.Ext(f.Name()) != ".chunk" {
				continue
			}
			offset, e := strconv.ParseInt(strings.TrimSuffix(f.Name(), ".chunk"), 10, 64)
			if e != nil {
				continue
			}
			info, e := f.Info()
			if e != nil {
				return nil, e
			}
			offsets[offset] = info.Size()
			bytes += info.Size()
		}
		item.Bytes = bytes
		if bytes == 0 {
			delete(c.items, hash)
			continue
		}
		item.Complete = complete
		if item.Complete {
			for offset := int64(0); offset < item.Length; offset += cacheChunkSize {
				expected := min64(cacheChunkSize, item.Length-offset)
				if offsets[offset] != expected {
					item.Complete = false
					break
				}
			}
			if bytes != item.Length {
				item.Complete = false
			}
		}
		c.items[hash] = item
		out = append(out, item)
	}
	if err := c.saveIndexLocked(); err != nil {
		return nil, err
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Artist != out[j].Artist {
			return out[i].Artist < out[j].Artist
		}
		return out[i].Title < out[j].Title
	})
	return out, nil
}

func (c *DiskCache) saveIndexLocked() error {
	b, err := json.Marshal(c.items)
	if err != nil {
		return err
	}
	tmp := filepath.Join(c.root, "index.json.tmp")
	if err = os.WriteFile(tmp, b, 0600); err != nil {
		return err
	}
	if err = os.Rename(tmp, filepath.Join(c.root, "index.json")); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return nil
}
func min64(a, b int64) int64 {
	if a < b {
		return a
	}
	return b
}

func (c *DiskCache) Clear() error {
	c.mu.Lock()
	defer c.mu.Unlock()
	entries, err := os.ReadDir(c.root)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if c.pinned[entry.Name()] > 0 {
			c.clearPending[entry.Name()] = true
			continue
		}
		if err := os.RemoveAll(filepath.Join(c.root, entry.Name())); err != nil {
			return err
		}
		delete(c.items, entry.Name())
		delete(c.clearPending, entry.Name())
	}
	return c.saveIndexLocked()
}

func (c *DiskCache) Usage() (int64, int64, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	var used int64
	err := filepath.Walk(c.root, func(p string, i os.FileInfo, e error) error {
		if e != nil {
			return e
		}
		if i.Mode().IsRegular() && strings.HasSuffix(p, ".chunk") {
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
			used += i.Size()
			key := filepath.Base(filepath.Dir(p))
			if c.pinned[key] > 0 {
				return nil
			}
			files = append(files, entry{p, i.Size(), i.ModTime()})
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
	if used > c.maxBytes {
		return os.ErrInvalid
	}
	for hash := range c.items {
		files, _ := filepath.Glob(filepath.Join(c.root, hash, "*.chunk"))
		if len(files) == 0 {
			delete(c.items, hash)
		}
	}
	if err := c.saveIndexLocked(); err != nil {
		return err
	}
	return nil
}
