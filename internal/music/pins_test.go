package music

import (
	"encoding/json"
	"testing"
)

func TestListenAgainPinStatesPreserveOrderAndDeduplicateIdentity(t *testing.T) {
	const raw = `{"contents":[{"musicCarouselShelfRenderer":{"contents":[
	{"musicTwoRowItemRenderer":{"title":{"simpleText":"Keep false"},"navigationEndpoint":{"watchEndpoint":{"videoId":"keepfalse01"}},"menu":{"menuRenderer":{"items":[{"toggleMenuServiceItemRenderer":{"defaultIcon":{"iconType":"KEEP"},"isToggled":false}}]}}}},
	{"musicTwoRowItemRenderer":{"title":{"simpleText":"Pinned one"},"navigationEndpoint":{"watchEndpoint":{"videoId":"pinnedone01"}},"menu":{"menuRenderer":{"items":[{"toggleMenuServiceItemRenderer":{"defaultIcon":{"iconType":"KEEP"},"isToggled":true}}]}}}},
	{"musicTwoRowItemRenderer":{"title":{"simpleText":"Pinned two"},"navigationEndpoint":{"watchEndpoint":{"videoId":"pinnedtwo01"}},"menu":{"menuRenderer":{"items":[{"menuServiceItemRenderer":{"icon":{"iconType":"KEEP_OFF"}}}]}}}},
	{"musicTwoRowItemRenderer":{"title":{"simpleText":"Duplicate"},"navigationEndpoint":{"watchEndpoint":{"videoId":"pinnedone01"}},"menu":{"menuRenderer":{"items":[{"toggleMenuServiceItemRenderer":{"defaultIcon":{"iconType":"KEEP"},"isToggled":true}}]}}}},
	{"musicTwoRowItemRenderer":{"title":{"simpleText":"Bookmark only"},"navigationEndpoint":{"watchEndpoint":{"videoId":"bookmark001"}},"menu":{"menuRenderer":{"items":[{"menuServiceItemRenderer":{"icon":{"iconType":"BOOKMARK_BORDER"}}}]}}}}
	]}}],"continuations":[{"nextContinuationData":{"continuation":"next-page"}}]}`
	var data any
	if err := json.Unmarshal([]byte(raw), &data); err != nil {
		t.Fatal(err)
	}
	items, known, continuation := ParseListenAgainPins(data)
	if !known || continuation != "next-page" || len(items) != 2 {
		t.Fatalf("pins=%+v known=%v continuation=%q", items, known, continuation)
	}
	if items[0].ID != "pinnedone01" || items[0].Title != "Pinned one" || items[0].SourceOrder == nil || *items[0].SourceOrder != 1 || items[1].ID != "pinnedtwo01" || items[1].SourceOrder == nil || *items[1].SourceOrder != 2 {
		t.Fatalf("pin order/dedup: %+v", items)
	}
	if items[0].PinnedToListenAgain == nil || !*items[0].PinnedToListenAgain || items[1].PinnedToListenAgain == nil || !*items[1].PinnedToListenAgain {
		t.Fatalf("pinned state missing: %+v", items)
	}
	var unknown any
	_ = json.Unmarshal([]byte(`{"menuRenderer":{"items":[{"menuServiceItemRenderer":{"icon":{"iconType":"BOOKMARK"}}}]}}`), &unknown)
	if ParseListenAgainPin(unknown) != nil {
		t.Fatal("unrelated bookmark icon became pin metadata")
	}
	var unknownHome any
	_ = json.Unmarshal([]byte(`{"contents":[{"musicCarouselShelfRenderer":{"contents":[{"musicTwoRowItemRenderer":{"title":{"simpleText":"Unknown"},"navigationEndpoint":{"watchEndpoint":{"videoId":"unknown0011"}},"menu":{"menuRenderer":{"items":[{"menuServiceItemRenderer":{"icon":{"iconType":"BOOKMARK_BORDER"}}}]}}}}]}}]}`), &unknownHome)
	unknownItems, metadataKnown, _ := ParseListenAgainPins(unknownHome)
	if metadataKnown || len(unknownItems) != 0 {
		t.Fatalf("unrecognized metadata became a known empty list: known=%v items=%+v", metadataKnown, unknownItems)
	}
}

func TestListenAgainPinMenuKeepsKnownFalseDistinctFromUnknown(t *testing.T) {
	cases := []struct {
		raw          string
		known, value bool
	}{{`{"toggleMenuServiceItemRenderer":{"defaultIcon":{"iconType":"KEEP"},"isToggled":false}}`, true, false}, {`{"toggleMenuServiceItemRenderer":{"defaultIcon":{"iconType":"KEEP"},"isToggled":true}}`, true, true}, {`{"menuServiceItemRenderer":{"icon":{"iconType":"KEEP_OFF"}}}`, true, true}, {`{"menuServiceItemRenderer":{"icon":{"iconType":"BOOKMARK"}}}`, false, false}}
	for _, tc := range cases {
		var data any
		if err := json.Unmarshal([]byte(tc.raw), &data); err != nil {
			t.Fatal(err)
		}
		got := ParseListenAgainPin(data)
		if (got != nil) != tc.known || got != nil && *got != tc.value {
			t.Errorf("%s => %v", tc.raw, got)
		}
	}
}
