package music

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"ytmusic-desktop/internal/model"
)

// AlbumLibraryInfo reads a scoped album menu/header, never a page's track rows.
func AlbumLibraryInfo(v any) (playlistID string, saved *bool) {
	targets := map[string]*bool{}
	walk(v, func(node map[string]any) bool {
		if toggle := object(node["toggleMenuServiceItemRenderer"]); len(toggle) > 0 {
			if id := str(nested(toggle, "defaultServiceEndpoint", "likeEndpoint", "target", "playlistId")); id != "" {
				var status *bool
				if liked, known := ParseLikeStatus(node); known {
					status = &liked
				}
				targets[id] = status
				return true
			}
		}
		if toggle := object(node["toggleButtonRenderer"]); len(toggle) > 0 {
			id := str(nested(toggle, "defaultServiceEndpoint", "likeEndpoint", "target", "playlistId"))
			if id == "" {
				id = str(nested(toggle, "toggledServiceEndpoint", "likeEndpoint", "target", "playlistId"))
			}
			if id != "" {
				var status *bool
				if isToggled, ok := toggle["isToggled"].(bool); ok {
					status = boolPtr(isToggled)
				} else if liked, known := ParseLikeStatus(node); known {
					status = &liked
				}
				if _, exists := targets[id]; !exists || targets[id] == nil {
					targets[id] = status
				}
				return true
			}
		}
		if id := str(nested(node, "likeEndpoint", "target", "playlistId")); id != "" {
			if _, exists := targets[id]; !exists {
				targets[id] = nil
			}
		}
		return false
	})
	if len(targets) == 1 {
		for id, status := range targets {
			return id, status
		}
	}
	return
}

func ParseAlbumLibraryPage(v any) (playlistID string, saved *bool) {
	walk(v, func(node map[string]any) bool {
		for _, key := range []string{"musicDetailHeaderRenderer", "musicResponsiveHeaderRenderer"} {
			if header, ok := node[key]; ok {
				id, status := AlbumLibraryInfo(header)
				if playlistID == "" {
					playlistID = id
					saved = status
				}
				return true
			}
		}
		return false
	})
	return
}

// PlaylistCapabilities captures tri-state ownership/mutation capabilities for a
// playlist page or item. Nil indicates unknown; false is explicit read-only;
// true is confirmed editable/reorderable/deletable.
type PlaylistCapabilities struct {
	Editable   *bool
	CanReorder *bool
	CanDelete  *bool
}

func boolPtr(v bool) *bool { return &v }

type capabilitySignals struct {
	explicitEditable   *bool
	explicitCanReorder *bool
	explicitCanDelete  *bool
	hasEditableHeader  bool
	hasMenuOrButtons   bool
	hasEditAction      bool
	hasReorderAction   bool
	hasDeleteAction    bool
}

func (s *capabilitySignals) inspectExplicitFlags(m map[string]any) {
	if len(m) == 0 {
		return
	}
	if v, ok := m["isEditable"].(bool); ok {
		s.explicitEditable = boolPtr(v)
	}
	if v, ok := m["editable"].(bool); ok && s.explicitEditable == nil {
		s.explicitEditable = boolPtr(v)
	}
	if v, ok := m["canReorder"].(bool); ok {
		s.explicitCanReorder = boolPtr(v)
	}
	if v, ok := m["isReorderable"].(bool); ok && s.explicitCanReorder == nil {
		s.explicitCanReorder = boolPtr(v)
	}
	if v, ok := m["canDelete"].(bool); ok {
		s.explicitCanDelete = boolPtr(v)
	}
}

func (s *capabilitySignals) inspectScopedControls(v any) {
	walk(v, func(m map[string]any) bool {
		s.inspectExplicitFlags(m)
		if _, ok := m["musicPlaylistEditHeaderRenderer"]; ok {
			s.hasEditableHeader = true
			s.hasEditAction = true
		}
		if menu := object(m["menuRenderer"]); len(menu) > 0 && len(arr(menu["items"])) > 0 {
			s.hasMenuOrButtons = true
		}
		if len(arr(m["buttons"])) > 0 || len(arr(m["topLevelButtons"])) > 0 {
			s.hasMenuOrButtons = true
		}
		if _, ok := m["playlistEditorEndpoint"]; ok {
			s.hasEditAction = true
		}
		if _, ok := m["editPlaylistEndpoint"]; ok {
			s.hasEditAction = true
		}
		if _, ok := m["deletePlaylistEndpoint"]; ok {
			s.hasDeleteAction = true
		}
		if _, ok := m["deletePlaylistServiceEndpoint"]; ok {
			s.hasDeleteAction = true
		}
		if edit := object(m["playlistEditEndpoint"]); len(edit) > 0 {
			for _, rawAction := range arr(edit["actions"]) {
				action := str(object(rawAction)["action"])
				switch action {
				case "ACTION_SET_PLAYLIST_NAME", "ACTION_SET_PLAYLIST_PRIVACY", "ACTION_SET_PLAYLIST_DESCRIPTION":
					s.hasEditAction = true
				case "ACTION_MOVE_VIDEO_BEFORE", "ACTION_MOVE_VIDEO_AFTER":
					s.hasEditAction = true
					s.hasReorderAction = true
				}
			}
		}
		for _, key := range []string{"menuNavigationItemRenderer", "menuServiceItemRenderer", "buttonRenderer"} {
			if ctrl := object(m[key]); len(ctrl) > 0 {
				s.hasMenuOrButtons = true
				icon := strings.ToUpper(str(nested(ctrl, "icon", "iconType")))
				label := strings.ToLower(strings.TrimSpace(text(ctrl["text"])))
				if label == "" {
					label = strings.ToLower(strings.TrimSpace(str(nested(ctrl, "accessibilityData", "accessibilityData", "label"))))
				}
				switch icon {
				case "EDIT", "PENCIL", "MODE_EDIT":
					s.hasEditAction = true
				case "DELETE", "TRASH":
					s.hasDeleteAction = true
				case "REORDER", "DRAG_HANDLE":
					s.hasReorderAction = true
				}
				if label == "edit playlist" || label == "edit" {
					s.hasEditAction = true
				}
				if label == "delete playlist" || label == "hapus playlist" {
					s.hasDeleteAction = true
				}
			}
		}
		return false
	})
}

func (s capabilitySignals) resolve() PlaylistCapabilities {
	var out PlaylistCapabilities
	known := s.explicitEditable != nil || s.explicitCanReorder != nil || s.explicitCanDelete != nil ||
		s.hasEditableHeader || s.hasEditAction || s.hasReorderAction || s.hasDeleteAction || s.hasMenuOrButtons
	if !known {
		return out
	}

	// Editable
	switch {
	case s.explicitEditable != nil:
		out.Editable = boolPtr(*s.explicitEditable)
	case s.hasEditableHeader || s.hasEditAction || s.hasReorderAction || s.hasDeleteAction:
		out.Editable = boolPtr(true)
	case s.hasMenuOrButtons:
		out.Editable = boolPtr(false)
	}

	// CanReorder
	switch {
	case s.explicitCanReorder != nil:
		out.CanReorder = boolPtr(*s.explicitCanReorder)
	case s.hasReorderAction:
		out.CanReorder = boolPtr(true)
	case out.Editable != nil:
		out.CanReorder = boolPtr(*out.Editable)
	}

	// CanDelete
	switch {
	case s.explicitCanDelete != nil:
		out.CanDelete = boolPtr(*s.explicitCanDelete)
	case s.hasDeleteAction:
		out.CanDelete = boolPtr(true)
	case out.Editable != nil && !*out.Editable:
		out.CanDelete = boolPtr(false)
	case s.hasMenuOrButtons:
		out.CanDelete = boolPtr(false)
	case s.hasEditableHeader:
		out.CanDelete = boolPtr(true)
	}

	return out
}

// ParsePlaylistItemCapabilities inspects a single playlist item renderer
// (its explicit flags and scoped menu) without touching sibling items.
func ParsePlaylistItemCapabilities(itemRenderer map[string]any) PlaylistCapabilities {
	if len(itemRenderer) == 0 {
		return PlaylistCapabilities{}
	}
	var s capabilitySignals
	s.inspectExplicitFlags(itemRenderer)
	if menu, ok := itemRenderer["menu"]; ok {
		s.inspectScopedControls(menu)
	}
	return s.resolve()
}

// ParsePlaylistPageCapabilities inspects playlist page headers and shelf-level
// capability flags without letting track-row menus leak into page capabilities.
func ParsePlaylistPageCapabilities(data any) PlaylistCapabilities {
	var s capabilitySignals
	isPlaylistPage := false

	walk(data, func(node map[string]any) bool {
		if raw, ok := node["musicEditablePlaylistDetailHeaderRenderer"]; ok {
			isPlaylistPage = true
			s.hasEditableHeader = true
			s.inspectScopedControls(raw)
			return true
		}
		if raw, ok := node["musicPlaylistShelfRenderer"]; ok {
			isPlaylistPage = true
			shelf := object(raw)
			s.inspectExplicitFlags(shelf)
			// Never recurse into shelf["contents"] so track rows cannot leak.
			return true
		}
		return false
	})

	// Inspect header renderers for explicit flags, buttons, and menus.
	walk(data, func(node map[string]any) bool {
		if _, ok := node["musicEditablePlaylistDetailHeaderRenderer"]; ok {
			return true // already inspected above
		}
		for _, key := range []string{"musicDetailHeaderRenderer", "musicResponsiveHeaderRenderer"} {
			if raw, ok := node[key]; ok {
				header := object(raw)
				var headerSignals capabilitySignals
				headerSignals.inspectExplicitFlags(header)
				if menu, ok := header["menu"]; ok {
					headerSignals.inspectScopedControls(menu)
				}
				if buttons, ok := header["buttons"]; ok {
					headerSignals.inspectScopedControls(buttons)
				}
				if headerSignals.explicitEditable != nil || headerSignals.explicitCanReorder != nil || headerSignals.explicitCanDelete != nil ||
					headerSignals.hasEditAction || headerSignals.hasReorderAction || headerSignals.hasDeleteAction {
					isPlaylistPage = true
				}
				if isPlaylistPage {
					if headerSignals.explicitEditable != nil && s.explicitEditable == nil {
						s.explicitEditable = headerSignals.explicitEditable
					}
					if headerSignals.explicitCanReorder != nil && s.explicitCanReorder == nil {
						s.explicitCanReorder = headerSignals.explicitCanReorder
					}
					if headerSignals.explicitCanDelete != nil && s.explicitCanDelete == nil {
						s.explicitCanDelete = headerSignals.explicitCanDelete
					}
					s.hasEditableHeader = s.hasEditableHeader || headerSignals.hasEditableHeader
					s.hasMenuOrButtons = s.hasMenuOrButtons || headerSignals.hasMenuOrButtons
					s.hasEditAction = s.hasEditAction || headerSignals.hasEditAction
					s.hasReorderAction = s.hasReorderAction || headerSignals.hasReorderAction
					s.hasDeleteAction = s.hasDeleteAction || headerSignals.hasDeleteAction
				}
				return true
			}
		}
		return false
	})

	if !isPlaylistPage {
		return PlaylistCapabilities{}
	}
	return s.resolve()
}

var trackCountPattern = regexp.MustCompile(`(?i)\b(\d+)\s*(?:songs?|tracks?|lagu)\b`)

func cleanSeparator(s string) string {
	s = strings.ReplaceAll(s, " • ", " · ")
	return strings.TrimSpace(s)
}

func isAlbumSubtitleType(s string) bool {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "album", "ep", "single", "singel":
		return true
	default:
		return false
	}
}

func albumWatchPlaylistID(v any) string {
	var found string
	walk(v, func(node map[string]any) bool {
		if found != "" {
			return true
		}
		if wp := object(node["watchPlaylistEndpoint"]); len(wp) > 0 {
			if pid := str(wp["playlistId"]); pid != "" && !strings.HasPrefix(pid, "RDAM") {
				found = pid
				return true
			}
		}
		return false
	})
	return found
}

// ParseAlbumHeader extracts structured album metadata from musicResponsiveHeaderRenderer
// or musicDetailHeaderRenderer. When forceAlbum is false, it only returns metadata if
// the page clearly represents an album (not a playlist or artist page).
func ParseAlbumHeader(data any, browseID string, forceAlbum bool) *model.AlbumMeta {
	isPlaylistPage := false
	walk(data, func(node map[string]any) bool {
		if _, ok := node["musicEditablePlaylistDetailHeaderRenderer"]; ok {
			isPlaylistPage = true
			return true
		}
		if _, ok := node["musicPlaylistShelfRenderer"]; ok {
			isPlaylistPage = true
			return true
		}
		return false
	})
	if isPlaylistPage && !forceAlbum {
		return nil
	}

	var header map[string]any
	walk(data, func(node map[string]any) bool {
		if len(header) > 0 {
			return true
		}
		for _, key := range []string{"musicResponsiveHeaderRenderer", "musicDetailHeaderRenderer"} {
			if raw, ok := node[key]; ok {
				header = object(raw)
				return true
			}
		}
		return false
	})
	if len(header) == 0 {
		return nil
	}

	title := strings.TrimSpace(text(header["title"]))
	subtitleRaw := text(header["subtitle"])
	secondSubtitleRaw := text(header["secondSubtitle"])
	playlistID, saved := AlbumLibraryInfo(header)
	if playlistID == "" {
		playlistID = albumWatchPlaylistID(header["buttons"])
	}
	if playlistID == "" {
		playlistID = albumWatchPlaylistID(header)
	}

	// Determine album type and year from subtitle runs.
	var albumType string
	var year int
	var subtitleParts []string
	var artists []string
	var artistBrowseID string

	// Modern two-column header carries artist in straplineTextOne + straplineThumbnail.
	for _, rawRun := range arr(nested(header, "straplineTextOne", "runs")) {
		run := object(rawRun)
		label := strings.TrimSpace(str(run["text"]))
		if label == "" || label == "•" || label == "·" || label == "," || label == "&" {
			continue
		}
		_, bid, _, pageType := endpoint(run["navigationEndpoint"])
		if strings.Contains(pageType, "ARTIST") || strings.HasPrefix(bid, "UC") {
			artists = append(artists, label)
			if artistBrowseID == "" {
				artistBrowseID = bid
			}
		} else if len(artists) == 0 {
			artists = append(artists, label)
		}
	}

	for _, rawRun := range arr(nested(header, "subtitle", "runs")) {
		run := object(rawRun)
		label := strings.TrimSpace(str(run["text"]))
		if label == "" || label == "•" || label == "·" {
			continue
		}
		_, bid, _, pageType := endpoint(run["navigationEndpoint"])
		if strings.Contains(pageType, "ARTIST") || strings.HasPrefix(bid, "UC") {
			if len(artists) == 0 {
				artists = append(artists, label)
			}
			if artistBrowseID == "" {
				artistBrowseID = bid
			}
			continue
		}
		if albumType == "" && isAlbumSubtitleType(label) {
			albumType = label
		}
		if year == 0 {
			if y := yearPattern.FindString(label); y != "" {
				year, _ = strconv.Atoi(y)
			}
		}
		subtitleParts = append(subtitleParts, label)
	}
	if year == 0 {
		if y := yearPattern.FindString(subtitleRaw); y != "" {
			year, _ = strconv.Atoi(y)
		}
	}

	// Fallback artist browseId from header menu ("Go to artist").
	if artistBrowseID == "" {
		walk(header["buttons"], func(node map[string]any) bool {
			if artistBrowseID != "" {
				return true
			}
			if nav := object(node["menuNavigationItemRenderer"]); len(nav) > 0 {
				_, bid, _, pageType := endpoint(nav["navigationEndpoint"])
				if strings.Contains(pageType, "ARTIST") || strings.HasPrefix(bid, "UC") {
					artistBrowseID = bid
					return true
				}
			}
			return false
		})
	}

	looksLikeAlbum := forceAlbum ||
		strings.HasPrefix(browseID, "MPRE") ||
		albumType != "" ||
		strings.HasPrefix(playlistID, "OLAK")
	if !looksLikeAlbum {
		return nil
	}

	// If header had nothing useful (e.g. unit test fixture with only a menu), don't fabricate an empty AlbumMeta.
	thumb := thumbnail(header["thumbnail"])
	artistAvatar := thumbnail(header["straplineThumbnail"])
	desc := strings.TrimSpace(text(nested(header, "description", "musicDescriptionShelfRenderer", "description")))
	if desc == "" {
		desc = strings.TrimSpace(text(header["description"]))
	}
	if title == "" && thumb == "" && len(artists) == 0 && albumType == "" && year == 0 && desc == "" && browseID == "" {
		return nil
	}

	// Parse track count & duration text from secondSubtitle ("12 songs • 44 minutes").
	var trackCount int
	var durationText string
	if m := trackCountPattern.FindStringSubmatch(secondSubtitleRaw); len(m) == 2 {
		trackCount, _ = strconv.Atoi(m[1])
	}
	for _, part := range strings.Split(strings.ReplaceAll(secondSubtitleRaw, " · ", " • "), " • ") {
		p := strings.TrimSpace(part)
		if p == "" {
			continue
		}
		if trackCountPattern.MatchString(p) {
			continue
		}
		if durationText == "" {
			durationText = p
		}
	}

	subtitle := strings.Join(subtitleParts, " · ")
	if subtitle == "" {
		subtitle = cleanSeparator(subtitleRaw)
	}

	return &model.AlbumMeta{
		Title:          title,
		Artist:         strings.Join(artists, ", "),
		ArtistBrowseID: artistBrowseID,
		ArtistAvatar:   artistAvatar,
		Thumbnail:      thumb,
		Type:           albumType,
		Year:           year,
		TrackCount:     trackCount,
		DurationText:   durationText,
		Subtitle:       subtitle,
		SecondSubtitle: cleanSeparator(secondSubtitleRaw),
		Description:    desc,
		BrowseID:       browseID,
		PlaylistID:     playlistID,
		LibrarySaved:   saved,
	}
}

func formatAlbumDuration(totalSeconds int) string {
	if totalSeconds <= 0 {
		return ""
	}
	mins := totalSeconds / 60
	if mins < 1 {
		return fmt.Sprintf("%d sec", totalSeconds)
	}
	if mins < 60 {
		if mins == 1 {
			return "1 minute"
		}
		return fmt.Sprintf("%d minutes", mins)
	}
	hours := mins / 60
	rem := mins % 60
	if rem == 0 {
		if hours == 1 {
			return "1 hour"
		}
		return fmt.Sprintf("%d hours", hours)
	}
	return fmt.Sprintf("%d hr %d min", hours, rem)
}

// ApplyAlbumMetadata propagates album cover, artist, album title, year, and playlistId
// onto the album's track shelf items and backfills count/duration if absent.
func ApplyAlbumMetadata(p *model.Page) {
	if p == nil || p.Album == nil {
		return
	}
	a := p.Album
	if a.Title != "" {
		p.Title = a.Title
	}
	enrichSong := func(item *model.Item) {
		if item.Kind != "song" {
			return
		}
		if item.Thumbnail == "" && a.Thumbnail != "" {
			item.Thumbnail = a.Thumbnail
		}
		if item.Artist == "" && a.Artist != "" {
			item.Artist = a.Artist
		}
		if item.ArtistBrowseID == "" && a.ArtistBrowseID != "" {
			item.ArtistBrowseID = a.ArtistBrowseID
		}
		if item.Album == "" && a.Title != "" {
			item.Album = a.Title
		}
		if item.AlbumBrowseID == "" && a.BrowseID != "" {
			item.AlbumBrowseID = a.BrowseID
		}
		if item.Year == 0 && a.Year > 0 {
			item.Year = a.Year
		}
		if item.PlaylistID == "" && a.PlaylistID != "" {
			item.PlaylistID = a.PlaylistID
		}
	}

	// Only enrich the primary album track shelf (first shelf containing songs) and matching items in p.Items.
	albumSongIDs := map[string]bool{}
	songCount := 0
	totalSeconds := 0
	for sIdx := range p.Shelves {
		hasSongs := false
		for _, item := range p.Shelves[sIdx].Items {
			if item.Kind == "song" {
				hasSongs = true
				break
			}
		}
		if !hasSongs {
			continue
		}
		for i := range p.Shelves[sIdx].Items {
			if p.Shelves[sIdx].Items[i].Kind == "song" {
				enrichSong(&p.Shelves[sIdx].Items[i])
				albumSongIDs[p.Shelves[sIdx].Items[i].ID] = true
				songCount++
				totalSeconds += p.Shelves[sIdx].Items[i].Duration
			}
		}
		break
	}
	for i := range p.Items {
		if p.Items[i].Kind == "song" && (len(albumSongIDs) == 0 || albumSongIDs[p.Items[i].ID]) {
			enrichSong(&p.Items[i])
		}
	}
	if songCount == 0 {
		for _, item := range p.Items {
			if item.Kind == "song" {
				songCount++
				totalSeconds += item.Duration
			}
		}
	}
	if a.TrackCount == 0 && songCount > 0 {
		a.TrackCount = songCount
	}
	if a.DurationText == "" && totalSeconds > 0 {
		a.DurationText = formatAlbumDuration(totalSeconds)
	}
	if a.SecondSubtitle == "" && a.TrackCount > 0 {
		parts := []string{}
		if a.TrackCount == 1 {
			parts = append(parts, "1 song")
		} else {
			parts = append(parts, fmt.Sprintf("%d songs", a.TrackCount))
		}
		if a.DurationText != "" {
			parts = append(parts, a.DurationText)
		}
		a.SecondSubtitle = strings.Join(parts, " · ")
	}
}

// EnsureAlbumBrowseMetadata guarantees that an explicit MPRE* album browse page
// gets its AlbumMeta (including BrowseID) populated and applied to tracks.
func EnsureAlbumBrowseMetadata(p *model.Page, data any, browseID string) {
	if p == nil || !strings.HasPrefix(browseID, "MPRE") {
		return
	}
	if p.Album == nil {
		p.Album = ParseAlbumHeader(data, browseID, true)
	}
	if p.Album != nil {
		if p.Album.BrowseID == "" {
			p.Album.BrowseID = browseID
		}
		ApplyAlbumMetadata(p)
	}
}
