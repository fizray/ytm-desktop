package model

import "strings"

// NormalizeItem repairs the old Home subtitle stored as an artist in saved queues.
// Only a known type prefix followed by a separator is removed.
func NormalizeItem(i Item) Item {
	if i.Kind != "song" {
		return i
	}
	for _, sep := range []string{" • ", " · "} {
		for _, prefix := range []string{"Song", "Video"} {
			if strings.HasPrefix(i.Artist, prefix+sep) {
				i.Artist = strings.TrimSpace(strings.Split(strings.TrimPrefix(i.Artist, prefix+sep), sep)[0])
				return i
			}
		}
	}
	return i
}

type Item struct {
	ID                  string `json:"id"`
	Title               string `json:"title"`
	Artist              string `json:"artist"`
	ArtistBrowseID      string `json:"artistBrowseId,omitempty"`
	Album               string `json:"album,omitempty"`
	AlbumBrowseID       string `json:"albumBrowseId,omitempty"`
	ReleaseDate         string `json:"releaseDate,omitempty"`
	Year                int    `json:"year,omitempty"`
	ViewCount           *int64 `json:"viewCount,omitempty"`
	Plays               string `json:"plays,omitempty"`
	LikeCount           *int64 `json:"likeCount,omitempty"`
	CommentCount        *int64 `json:"commentCount,omitempty"`
	MusicVideoType      string `json:"musicVideoType,omitempty"`
	AudioCounterpartID  string `json:"audioCounterpartId,omitempty"`
	PinnedToListenAgain *bool  `json:"pinnedToListenAgain,omitempty"`
	SourceOrder         *int   `json:"sourceOrder,omitempty"`
	Thumbnail           string `json:"thumbnail,omitempty"`
	Duration            int    `json:"duration"`
	Kind                string `json:"kind"`
	BrowseID            string `json:"browseId,omitempty"`
	PlaylistID          string `json:"playlistId,omitempty"`
	SetVideoID          string `json:"setVideoId,omitempty"`
	Liked               bool   `json:"liked,omitempty"`
	LibrarySaved        *bool  `json:"librarySaved,omitempty"`
	Editable            *bool  `json:"editable,omitempty"`
	CanReorder          *bool  `json:"canReorder,omitempty"`
	CanDelete           *bool  `json:"canDelete,omitempty"`
	Recommended         bool   `json:"recommended,omitempty"`
	ShuffleOrder        *int   `json:"shuffleOrder,omitempty"`
	QueueSource         string `json:"queueSource,omitempty"`
}

type Shelf struct {
	Title    string `json:"title"`
	Items    []Item `json:"items"`
	BrowseID string `json:"browseId,omitempty"`
	Params   string `json:"params,omitempty"`
}

type AlbumMeta struct {
	Title          string `json:"title,omitempty"`
	Artist         string `json:"artist,omitempty"`
	ArtistBrowseID string `json:"artistBrowseId,omitempty"`
	ArtistAvatar   string `json:"artistAvatar,omitempty"`
	Thumbnail      string `json:"thumbnail,omitempty"`
	Type           string `json:"type,omitempty"`
	Year           int    `json:"year,omitempty"`
	TrackCount     int    `json:"trackCount,omitempty"`
	DurationText   string `json:"durationText,omitempty"`
	Subtitle       string `json:"subtitle,omitempty"`
	SecondSubtitle string `json:"secondSubtitle,omitempty"`
	Description    string `json:"description,omitempty"`
	BrowseID       string `json:"browseId,omitempty"`
	PlaylistID     string `json:"playlistId,omitempty"`
	LibrarySaved   *bool  `json:"librarySaved,omitempty"`
}

type Page struct {
	Title        string     `json:"title"`
	Shelves      []Shelf    `json:"shelves"`
	Items        []Item     `json:"items"`
	Personal     bool       `json:"personal"`
	Continuation string     `json:"continuation,omitempty"`
	Album        *AlbumMeta `json:"album,omitempty"`
	Editable     *bool      `json:"editable,omitempty"`
	CanReorder   *bool      `json:"canReorder,omitempty"`
	CanDelete    *bool      `json:"canDelete,omitempty"`
}

type State struct {
	Version   int     `json:"version"`
	Queue     []Item  `json:"queue"`
	Index     int     `json:"index"`
	Position  float64 `json:"position"`
	Volume    float64 `json:"volume"`
	Autoplay  bool    `json:"autoplay"`
	QueueOpen bool    `json:"queueOpen"`
	Quality   string  `json:"quality"`
	Shuffle   bool    `json:"shuffle"`
	Repeat    string  `json:"repeat,omitempty"`
}

func DefaultState() State {
	return State{Version: 1, Queue: []Item{}, Index: -1, Volume: .7, Autoplay: true, QueueOpen: true, Quality: "highest"}
}
