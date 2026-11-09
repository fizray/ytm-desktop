package music

import (
	"sort"
	"ytmusic-desktop/internal/model"
)

func ParseListenAgainPin(menu any) *bool {
	var pinned *bool
	walkOrdered(menu, func(m map[string]any) bool {
		renderer := object(m["toggleMenuServiceItemRenderer"])
		if len(renderer) == 0 {
			renderer = object(m["menuServiceItemRenderer"])
		}
		if len(renderer) == 0 {
			return false
		}
		icon := str(nested(renderer, "defaultIcon", "iconType"))
		if icon == "" {
			icon = str(nested(renderer, "icon", "iconType"))
		}
		if icon != "KEEP" && icon != "KEEP_OFF" {
			return false
		}
		value := icon == "KEEP_OFF"
		if icon == "KEEP" {
			value, _ = renderer["isToggled"].(bool)
		}
		pinned = &value
		return true
	})
	return pinned
}

func ParseListenAgainPins(data any) (items []model.Item, known bool, continuation string) {
	items = []model.Item{}
	continuation = ParsePage(data, "", false).Continuation
	seen := map[string]bool{}
	sourceOrder := 0
	collect := func(v any) {
		walkOrdered(v, func(m map[string]any) bool {
			for _, key := range []string{"musicResponsiveListItemRenderer", "musicTwoRowItemRenderer"} {
				raw, ok := m[key]
				if !ok {
					continue
				}
				item := parseItem(raw, key == "musicResponsiveListItemRenderer")
				if item.Kind != "song" || item.ID == "" {
					return true
				}
				order := sourceOrder
				sourceOrder++
				if item.PinnedToListenAgain != nil {
					known = true
				}
				if item.PinnedToListenAgain == nil || !*item.PinnedToListenAgain {
					return true
				}
				identity := item.Kind + ":" + item.ID
				if seen[identity] {
					return true
				}
				seen[identity] = true
				item.SourceOrder = &order
				items = append(items, item)
				return true
			}
			return false
		})
	}
	walkOrdered(data, func(m map[string]any) bool {
		for _, key := range []string{"musicCarouselShelfRenderer", "musicShelfRenderer", "musicPlaylistShelfRenderer", "gridRenderer", "musicShelfContinuation", "musicPlaylistShelfContinuation", "gridContinuation"} {
			if shelf, ok := m[key]; ok {
				collect(shelf)
				return true
			}
		}
		return false
	})
	return
}

func walkOrdered(v any, visit func(map[string]any) bool) {
	switch x := v.(type) {
	case map[string]any:
		if visit(x) {
			return
		}
		keys := make([]string, 0, len(x))
		for key := range x {
			keys = append(keys, key)
		}
		sort.Strings(keys)
		for _, key := range keys {
			walkOrdered(x[key], visit)
		}
	case []any:
		for _, child := range x {
			walkOrdered(child, visit)
		}
	}
}
