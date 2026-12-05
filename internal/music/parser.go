package music

import (
	"fmt"
	"strconv"
	"strings"
	"ytmusic-desktop/internal/model"
)

func object(v any) map[string]any { m, _ := v.(map[string]any); return m }
func arr(v any) []any             { a, _ := v.([]any); return a }
func str(v any) string            { s, _ := v.(string); return s }
func nested(v any, keys ...string) any {
	for _, k := range keys {
		v = object(v)[k]
	}
	return v
}
func text(v any) string {
	m := object(v)
	if s := str(m["simpleText"]); s != "" {
		return s
	}
	var b strings.Builder
	for _, run := range arr(m["runs"]) {
		b.WriteString(str(object(run)["text"]))
	}
	return b.String()
}
func duration(s string) int {
	parts := strings.Split(s, ":")
	if len(parts) < 2 || len(parts) > 3 {
		return 0
	}
	n := 0
	for _, p := range parts {
		x, err := strconv.Atoi(p)
		if err != nil {
			return 0
		}
		n = n*60 + x
	}
	return n
}
func thumbnail(v any) string {
	var found string
	bestWidth := -1
	walk(v, func(m map[string]any) bool {
		if a := arr(m["thumbnails"]); len(a) > 0 {
			for _, t := range a {
				tm := object(t)
				u := str(tm["url"])
				if !strings.HasPrefix(u, "https://") {
					continue
				}
				w := 0
				if wf, ok := tm["width"].(float64); ok {
					w = int(wf)
				} else if wi, ok := tm["width"].(int); ok {
					w = wi
				}
				if w >= bestWidth {
					bestWidth = w
					found = u
				}
			}
			return true
		}
		return false
	})
	return found
}
func walk(v any, visit func(map[string]any) bool) {
	switch x := v.(type) {
	case map[string]any:
		if visit(x) {
			return
		}
		for _, v := range x {
			walk(v, visit)
		}
	case []any:
		for _, v := range x {
			walk(v, visit)
		}
	}
}
func endpoint(v any) (video, browse, playlist, kind string) {
	walk(v, func(m map[string]any) bool {
		if w := object(m["watchEndpoint"]); len(w) > 0 && video == "" {
			video = str(w["videoId"])
			playlist = str(w["playlistId"])
		}
		if b := object(m["browseEndpoint"]); len(b) > 0 && browse == "" {
			browse = str(b["browseId"])
			kind = str(nested(b, "browseEndpointContextSupportedConfigs", "browseEndpointContextMusicConfig", "pageType"))
		}
		return false
	})
	return
}
func extractMenuBrowseIDs(menu any) (artistBrowseID, albumBrowseID string) {
	walk(menu, func(m map[string]any) bool {
		if artistBrowseID != "" && albumBrowseID != "" {
			return true
		}
		if b := object(m["browseEndpoint"]); len(b) > 0 {
			bid := str(b["browseId"])
			pageType := str(nested(b, "browseEndpointContextSupportedConfigs", "browseEndpointContextMusicConfig", "pageType"))
			if bid != "" {
				if artistBrowseID == "" && (strings.Contains(pageType, "ARTIST") || strings.HasPrefix(bid, "UC")) {
					artistBrowseID = bid
				}
				if albumBrowseID == "" && (strings.Contains(pageType, "ALBUM") || strings.HasPrefix(bid, "MPRE")) {
					albumBrowseID = bid
				}
			}
		}
		return false
	})
	return
}

func parseBylineRuns(node any) (artist, artistBrowseID, album, albumBrowseID, releaseDate string, year int) {
	artists := []string{}
	for _, rawRun := range arr(object(node)["runs"]) {
		run := object(rawRun)
		label := strings.TrimSpace(str(run["text"]))
		if label == "" || label == "•" || label == "·" || label == "," || label == "&" {
			continue
		}
		_, bid, _, pageType := endpoint(run["navigationEndpoint"])
		if strings.Contains(pageType, "ARTIST") || (pageType == "" && strings.HasPrefix(bid, "UC")) {
			artists = append(artists, label)
			if artistBrowseID == "" && bid != "" {
				artistBrowseID = bid
			}
			continue
		}
		if strings.Contains(pageType, "ALBUM") || (pageType == "" && strings.HasPrefix(bid, "MPRE")) {
			if album == "" {
				album = label
			}
			if albumBrowseID == "" && bid != "" {
				albumBrowseID = bid
			}
			continue
		}
		if year == 0 && len(label) == 4 {
			if y, err := strconv.Atoi(label); err == nil && y >= 1900 && y <= 2099 {
				year = y
				releaseDate = label
			}
		}
	}
	if len(artists) > 0 {
		artist = strings.Join(artists, ", ")
		return
	}
	rawText := strings.TrimSpace(text(node))
	if rawText == "" {
		return
	}
	parts := strings.Split(strings.ReplaceAll(rawText, " · ", " • "), " • ")
	filtered := make([]string, 0, len(parts))
	for _, part := range parts {
		p := strings.TrimSpace(part)
		if p == "" || p == "Song" || p == "Video" {
			continue
		}
		if len(p) == 4 {
			if y, err := strconv.Atoi(p); err == nil && y >= 1900 && y <= 2099 {
				if year == 0 {
					year = y
					releaseDate = p
				}
				continue
			}
		}
		if duration(p) > 0 {
			continue
		}
		filtered = append(filtered, p)
	}
	if len(filtered) > 0 {
		artist = filtered[0]
	}
	if len(filtered) > 1 && album == "" {
		album = filtered[1]
	}
	return
}

func parseItem(v any, responsive bool) model.Item {
	m := object(v)
	item := model.Item{Kind: "song"}
	meta := metadataFromRenderer(m)
	item.ReleaseDate = meta.ReleaseDate
	item.Year = meta.Year
	item.ViewCount = meta.ViewCount
	item.LikeCount = meta.LikeCount
	item.CommentCount = meta.CommentCount
	item.MusicVideoType = meta.MusicVideoType
	item.Thumbnail = thumbnail(m["thumbnail"])
	if item.Thumbnail == "" {
		item.Thumbnail = thumbnail(m["thumbnailRenderer"])
	}
	var titleNode, subtitleNode any
	if responsive {
		cols := arr(m["flexColumns"])
		if len(cols) > 0 {
			titleNode = nested(cols[0], "musicResponsiveListItemFlexColumnRenderer", "text")
		}
		if len(cols) > 1 {
			subtitleNode = nested(cols[1], "musicResponsiveListItemFlexColumnRenderer", "text")
		}
		for _, col := range arr(m["fixedColumns"]) {
			if n := duration(text(nested(col, "musicResponsiveListItemFixedColumnRenderer", "text"))); n > 0 {
				item.Duration = n
			}
		}
	} else {
		titleNode = m["title"]
		subtitleNode = m["subtitle"]
	}
	item.Title = text(titleNode)
	item.Artist = text(subtitleNode)
	{
		artists := []string{}
		metadataNodes := []any{subtitleNode}
		if responsive {
			for _, col := range arr(m["flexColumns"])[min(2, len(arr(m["flexColumns"]))):] {
				metadataNodes = append(metadataNodes, nested(col, "musicResponsiveListItemFlexColumnRenderer", "text"))
			}
		}
		for _, node := range metadataNodes {
			colText := strings.TrimSpace(text(node))
			hasEntityLink := false
			for _, rawRun := range arr(object(node)["runs"]) {
				run := object(rawRun)
				_, browseID, _, pageType := endpoint(run["navigationEndpoint"])
				if strings.Contains(pageType, "ARTIST") {
					artists = append(artists, str(run["text"]))
					if item.ArtistBrowseID == "" && browseID != "" {
						item.ArtistBrowseID = browseID
					}
					hasEntityLink = true
				}
				if strings.Contains(pageType, "ALBUM") {
					item.Album = str(run["text"])
					if item.AlbumBrowseID == "" && browseID != "" {
						item.AlbumBrowseID = browseID
					}
					hasEntityLink = true
				}
			}
			if !hasEntityLink && item.Plays == "" && isPlayCountLabel(colText) {
				item.Plays = colText
			}
		}
		if len(artists) > 0 {
			item.Artist = strings.Join(artists, ", ")
		} else if isPlayCountLabel(item.Artist) {
			item.Artist = ""
		} else {
			item = model.NormalizeItem(item)
			item.Artist = strings.TrimSpace(strings.Split(strings.ReplaceAll(item.Artist, " · ", " • "), " • ")[0])
		}
	}
	// Only primary title/navigation/play endpoints determine identity. Artist links must not reclassify a song.
	primary := []any{m["navigationEndpoint"], titleNode, m["overlay"], m["playButton"]}
	vid, bid, pid, typ := endpoint(primary)
	navVideo, navBrowse, _, navType := endpoint([]any{m["navigationEndpoint"], titleNode})
	if navBrowse != "" && navVideo == "" {
		vid = ""
		bid = navBrowse
		typ = navType
	}
	if vid == "" && bid == "" {
		vid = str(nested(m, "playlistItemData", "videoId"))
	}
	item.ID = vid
	item.BrowseID = bid
	item.PlaylistID = pid
	if item.ID == "" {
		item.Kind = "album"
		item.ID = bid
		if strings.Contains(typ, "ARTIST") || strings.HasPrefix(bid, "UC") {
			item.Kind = "artist"
		} else if strings.Contains(typ, "PLAYLIST") || strings.HasPrefix(bid, "VL") {
			item.Kind = "playlist"
		}
	}
	if item.ID == "" {
		item.ID = str(nested(m, "playlistItemData", "videoId"))
	}
	if item.Kind != "song" {
		item.Artist = text(subtitleNode)
	} else {
		item.PinnedToListenAgain = ParseListenAgainPin(m["menu"])
		if item.ArtistBrowseID == "" || item.AlbumBrowseID == "" {
			menuArtist, menuAlbum := extractMenuBrowseIDs(m["menu"])
			if item.ArtistBrowseID == "" {
				item.ArtistBrowseID = menuArtist
			}
			if item.AlbumBrowseID == "" {
				item.AlbumBrowseID = menuAlbum
			}
		}
	}
	for _, p := range strings.Split(strings.ReplaceAll(text(subtitleNode), " · ", " • "), " • ") {
		if n := duration(p); n > 0 {
			item.Duration = n
		}
	}
	if item.Duration == 0 {
		for _, col := range arr(m["flexColumns"]) {
			for _, part := range strings.Split(text(nested(col, "musicResponsiveListItemFlexColumnRenderer", "text")), " • ") {
				if n := duration(part); n > 0 {
					item.Duration = n
				}
			}
		}
	}
	item.SetVideoID = str(nested(m, "playlistItemData", "playlistSetVideoId"))
	item.Liked, _ = ParseLikeStatus(m["menu"])
	if item.Kind == "album" {
		id, saved := AlbumLibraryInfo(m["menu"])
		if id != "" {
			item.PlaylistID = id
		}
		item.LibrarySaved = saved
	}
	if item.Kind == "playlist" {
		caps := ParsePlaylistItemCapabilities(m)
		item.Editable = caps.Editable
		item.CanReorder = caps.CanReorder
		item.CanDelete = caps.CanDelete
	}
	return item
}

// Toggle menu endpoints describe the action available, the inverse of current state.
func ParseLikeStatus(v any) (liked, known bool) {
	walk(v, func(m map[string]any) bool {
		if known {
			return true
		}
		if status := str(m["likeStatus"]); status != "" {
			liked, known = status == "LIKE", status == "LIKE" || status == "INDIFFERENT" || status == "DISLIKE"
			return known
		}
		if toggle := object(m["toggleMenuServiceItemRenderer"]); len(toggle) > 0 {
			status := str(nested(toggle, "defaultServiceEndpoint", "likeEndpoint", "status"))
			if status == "LIKE" || status == "INDIFFERENT" {
				liked, known = status == "INDIFFERENT", true
				return true
			}
		}
		if toggle := object(m["toggleButtonRenderer"]); len(toggle) > 0 {
			status := str(nested(toggle, "defaultServiceEndpoint", "likeEndpoint", "status"))
			if status == "LIKE" || status == "INDIFFERENT" {
				if isToggled, ok := toggle["isToggled"].(bool); ok {
					liked, known = isToggled, true
				} else {
					liked, known = status == "INDIFFERENT", true
				}
				return true
			}
		}
		return false
	})
	return
}

// ParseTrackLike never borrows the state of a different recommendation.
func ParseTrackLike(data any, id string) (liked, known bool) {
	walk(data, func(m map[string]any) bool {
		if r := object(m["playlistPanelVideoRenderer"]); str(r["videoId"]) == id {
			liked, known = ParseLikeStatus(r["menu"])
			return true
		}
		return known
	})
	return
}

func ParsePage(data any, title string, personal bool) model.Page {
	p := model.Page{Title: title, Personal: personal, Shelves: []model.Shelf{}, Items: []model.Item{}}
	walk(data, func(m map[string]any) bool {
		if p.Continuation != "" {
			return true
		}
		if value := str(nested(m, "nextContinuationData", "continuation")); value != "" {
			p.Continuation = value
			return true
		}
		if value := str(nested(m, "continuationItemRenderer", "continuationEndpoint", "continuationCommand", "token")); value != "" {
			p.Continuation = value
			return true
		}
		return false
	})
	seen := map[string]bool{}
	collect := func(v any) []model.Item {
		out := []model.Item{}
		walk(v, func(m map[string]any) bool {
			if raw, ok := m["playlistPanelVideoRenderer"]; ok {
				r := object(raw)
				id := str(r["videoId"])
				if id != "" {
					liked, _ := ParseLikeStatus(r["menu"])
					meta := metadataFromRenderer(r)
					artist, artistBrowseID, album, albumBrowseID, releaseDate, year := parseBylineRuns(r["longBylineText"])
					if artist == "" {
						artist = text(r["shortBylineText"])
					}
					if artist == "" {
						artist = text(r["longBylineText"])
					}
					if artistBrowseID == "" || albumBrowseID == "" {
						menuArtist, menuAlbum := extractMenuBrowseIDs(r["menu"])
						if artistBrowseID == "" {
							artistBrowseID = menuArtist
						}
						if albumBrowseID == "" {
							albumBrowseID = menuAlbum
						}
					}
					if meta.Year > 0 {
						year = meta.Year
					}
					if meta.ReleaseDate != "" {
						releaseDate = meta.ReleaseDate
					}
					out = append(out, model.Item{
						ID:             id,
						Title:          text(r["title"]),
						Artist:         artist,
						ArtistBrowseID: artistBrowseID,
						Album:          album,
						AlbumBrowseID:  albumBrowseID,
						ReleaseDate:    releaseDate,
						Year:           year,
						MusicVideoType: meta.MusicVideoType,
						Thumbnail:      thumbnail(r["thumbnail"]),
						Duration:       duration(text(r["lengthText"])),
						Kind:           "song",
						Liked:          liked,
					})
				}
				return true
			}
			for _, key := range []string{"musicResponsiveListItemRenderer", "musicTwoRowItemRenderer"} {
				if raw, ok := m[key]; ok {
					i := parseItem(raw, key == "musicResponsiveListItemRenderer")
					if i.ID != "" && i.Title != "" {
						out = append(out, i)
					}
					return true
				}
			}
			return false
		})
		return out
	}
	walk(data, func(m map[string]any) bool {
		for _, key := range []string{"musicCarouselShelfRenderer", "musicShelfRenderer", "musicPlaylistShelfRenderer", "gridRenderer"} {
			if raw, ok := m[key]; ok {
				r := object(raw)
				items := collect(r)
				header := object(nested(r, "header", "musicCarouselShelfBasicHeaderRenderer"))
				var browseID, params string
				for _, candidate := range []any{nested(header, "moreContentButton", "buttonRenderer", "navigationEndpoint"), r["bottomEndpoint"], header["title"], r["title"]} {
					walk(candidate, func(node map[string]any) bool {
						if browseID != "" {
							return true
						}
						if endpoint := object(node["browseEndpoint"]); str(endpoint["browseId"]) != "" {
							browseID = str(endpoint["browseId"])
							params = str(endpoint["params"])
							return true
						}
						return false
					})
					if browseID != "" {
						break
					}
				}
				if len(items) == 0 && browseID == "" {
					return true
				}
				name := text(r["title"])
				if name == "" {
					name = text(nested(r, "header", "musicCarouselShelfBasicHeaderRenderer", "title"))
				}
				if name == "" {
					name = title
				}
				p.Shelves = append(p.Shelves, model.Shelf{Title: name, Items: items, BrowseID: browseID, Params: params})
				for _, i := range items {
					identity := i.Kind + ":" + i.ID
					if i.Kind == "song" && i.SetVideoID != "" {
						identity += ":" + i.SetVideoID
					}
					if !seen[identity] {
						p.Items = append(p.Items, i)
						seen[identity] = true
					}
				}
				return true
			}
		}
		return false
	})
	if len(p.Items) == 0 {
		p.Items = collect(data)
		if len(p.Items) > 0 {
			p.Shelves = append(p.Shelves, model.Shelf{Title: title, Items: p.Items})
		}
	}
	caps := ParsePlaylistPageCapabilities(data)
	p.Editable = caps.Editable
	p.CanReorder = caps.CanReorder
	p.CanDelete = caps.CanDelete
	if album := ParseAlbumHeader(data, "", false); album != nil {
		p.Album = album
		ApplyAlbumMetadata(&p)
	}
	return p
}

func isPlayCountLabel(s string) bool {
	lower := strings.ToLower(strings.TrimSpace(s))
	return lower != "" && (strings.Contains(lower, " plays") || strings.HasSuffix(lower, " play") || strings.Contains(lower, " diputar") || strings.Contains(lower, " kali diputar"))
}

func ParseAccount(data any) string {
	name := ""
	walk(data, func(m map[string]any) bool {
		if h := object(m["activeAccountHeaderRenderer"]); len(h) > 0 {
			name = text(h["accountName"])
			return true
		}
		return false
	})
	return name
}

func ParseAccountIdentity(data any) string {
	identity := ""
	walk(data, func(m map[string]any) bool {
		if h := object(m["activeAccountHeaderRenderer"]); len(h) > 0 {
			identity = text(h["email"])
			if identity == "" {
				identity = text(h["channelHandle"])
			}
			if identity == "" {
				identity = text(h["accountName"])
			}
			return true
		}
		return false
	})
	return identity
}

func ParseSuggestions(data any) []string {
	seen := map[string]bool{}
	out := []string{}
	walk(data, func(m map[string]any) bool {
		if s := text(m["suggestion"]); s != "" && !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
		return false
	})
	return out
}

func SearchParams(kind string) string {
	switch kind {
	case "song":
		return "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D"
	case "album":
		return "EgWKAQIYAWoKEAkQChAFEAMQBA%3D%3D"
	case "artist":
		return "EgWKAQIgAWoKEAkQChAFEAMQBA%3D%3D"
	case "playlist":
		return "EgWKAQIoAWoKEAkQChAFEAMQBA%3D%3D"
	}
	return ""
}

func DebugCount(p model.Page) string {
	return fmt.Sprintf("%d shelves, %d items", len(p.Shelves), len(p.Items))
}
