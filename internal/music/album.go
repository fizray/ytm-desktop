package music

import "strings"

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
