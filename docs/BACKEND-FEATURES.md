# Backend feature API contract

All `/api/*` requests use `X-YTM-Client: desktop`.

- `GET /api/preferences` returns versioned preferences: `version`, `hiddenShelves` (string array), `hideVideos`, `musicOnly`, `theme` (`system|light|dark`), `font` (`system|sans|serif`), `reduceMotion`, `playerMode` (`full|compact`), `language`, `crossfadeSeconds` (0–12). `PUT` accepts the same complete object and validates before saving.
- `GET /api/cache` returns `{audio:{usedBytes,maxBytes},images:{usedBytes,maxBytes}}`. `DELETE /api/cache` clears both managed cache namespaces. Preferences hold separate `audioCacheBytes` and `imageCacheBytes` limits.
- `GET /api/image?url=` fetches/caches HTTPS artwork only from `ytimg.com`, `googleusercontent.com`, and `ggpht.com` subdomains. Responses are limited to 10 MiB and an 8 second client timeout.
- `GET /api/listening` returns `{version,events}`. Event fields: `sessionId`, `trackId`, `title`, `artist`, optional `album`, `startedAt`, and accumulated `durationSeconds`.
- `GET /api/backup` exports `{version:1,state,listeningHistory}`. `POST` accepts that object; state and the history schema are validated before import.
- `GET /api/lyrics?id=&title=&artist=&album=&duration=&provider=` returns `{document,statuses}`; provider failure returns HTTP 502 with `{document:null,statuses,error}`. Timing values are Go duration nanoseconds in JSON. Providers are `lrclib` and `youtube-music`; provider status distinguishes unavailable, disabled, failed, timeout and success.

The application initializes audio and image caches under separate managed data directories. Listening records update by playback session. This does not infer Google or Last.fm history. Catalog/library account mutations are not exposed by this backend increment; public account operations need account-backed response verification before being marked complete. Backup version 1 contains player state, local listening history and validated feature preferences. Import validates all three before writing and restores prior persisted values if a subsequent write fails.
