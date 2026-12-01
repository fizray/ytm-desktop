package music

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
