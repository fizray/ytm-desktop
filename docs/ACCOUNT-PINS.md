# Listen again account pins

## API

`GET /api/listen-again/pins?continuation=` reads the authenticated account's YouTube Music Home response. It returns:

```json
{
  "known": true,
  "items": [
    {
      "id": "video-id",
      "kind": "song",
      "title": "Song title",
      "artist": "Artist",
      "thumbnail": "https://…",
      "duration": 214,
      "pinnedToListenAgain": true,
      "sourceOrder": 0
    }
  ],
  "continuation": "optional-token"
}
```

`known:false` means the current response had no recognized Listen again pin metadata. `known:true` with an empty `items` array means pin metadata was present and no songs were pinned. Items are filtered to songs with the account pin state `true`, deduplicated by song video ID, and keep source order. Call again with the returned continuation token to read the next Home segment; append results while deduplicating by `id`.

The endpoint requires a nonexpired Google session and returns HTTP 401 otherwise. Upstream errors return HTTP 502. It is read-only: no feedback endpoints or mutation tokens are sent, saved, or exposed. The parser recognizes only the primary song menu's `KEEP` toggle state and `KEEP_OFF` action icon. `BOOKMARK` and `BOOKMARK_BORDER` describe unrelated library state and are ignored. A missing KEEP entry remains unknown; `KEEP` with missing `isToggled` follows the upstream parser's false mapping.

The Home request uses `browseId: FEmusic_home` and the response continuation token. Menu semantics follow [`parse_song_menu_data`](https://github.com/sigma67/ytmusicapi/blob/main/ytmusicapi/parsers/songs.py#L710-L825); the upstream project's [FAQ](https://ytmusicapi.readthedocs.io/en/stable/_sources/faq.rst.txt) describes its supported Home and library reads.

## Validation status

Parser and endpoint behavior are covered with sanitized response fixtures, including unknown, false, true, order/deduplication, continuation, authentication, and upstream error cases. This is not proof that the current signed-in user's Home response has the same metadata or pin order. Keep LIB09 at CHECK until a user-approved isolated-account capture verifies that live path. No account data or tokens are committed.

## Frontend behavior

The account sidebar reads this endpoint while Google is connected. It distinguishes unavailable pin metadata (`known:false`) from a recognized empty pin list (`known:true`, no items), retains endpoint order, and deduplicates page continuations by song ID. Refresh restarts from the first page; “Muat lainnya” appends one continuation page. Selecting a pin passes the displayed pin list as the playback queue context. The UI does not add or remove pins.

Logout and explicit account switching abort the in-flight request and clear rendered pins. Request generations also reject late results from an aborted account scope. Sanitized Playwright fixtures cover order, deduplication, paging, unknown versus empty, and playback context. The delayed-response-after-logout case is currently skipped: its fixture does not render the Settings control needed to reach logout, despite the connected-account status fixture. This does not verify stale-result handling after logout or a live signed-in account; LIB09 remains CHECK.
