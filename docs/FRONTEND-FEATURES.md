# Frontend feature integration checkpoint

The frontend now loads and saves the versioned `/api/preferences` document. It exposes player mode, theme, font, reduced motion and language preferences. Video/music-only filters are omitted until the catalog supplies reliable classification; no title heuristic is used.

Full mode shows a prominent now-playing cover and detail stage with Up next in the side panel. Compact mode replaces that side panel with Now Playing and a short Up next list. The shared player bar and audio elements remain mounted through mode changes. Fullscreen uses the document fullscreen API. Artwork color is sampled from the current cover with a cross-origin-safe fallback; theme, font and reduced-motion preferences apply to the app shell. The language picker applies core navigation labels in Indonesian and English. The player bar opens a lyrics modal. It calls `GET /api/lyrics` for the selected track, cancels stale requests on track/provider changes, displays line and provider supplied word timings, highlights the active line/word, seeks from a selected line, adjusts timing offset, shows provider results and falls back to plain lyrics. Romanization control reports unavailable until a real adapter exists. UI accepts Go duration nanoseconds.

Validation: frontend TypeScript build, unit suite and e2e/features.spec.ts pass. Browser screenshots are saved to artifacts/full-player.png and artifacts/compact-player.png. Video classification, full-app translation beyond core navigation labels, lyrics translation/romanization, playlist reorder, image cached-list view and genre lookup remain unfinished or backend-dependent.



Catalogue/cache/Replay: added debounced, abortable suggestions and local query history; owned playlist create/rename/privacy/delete; album-save request; title/artist/album sorting for library song rows; audio and image cache usage/clear; local-history Replay periods, aggregates and PNG export; validated JSON backup import/export with confirmation. Images from approved hosts use /api/image via authenticated Blob fetch before display and palette sampling. Account mutations require live account-backed validation; album save remains CHECK per backend contract. Cache limits are included in complete preference writes. Replay aggregates are covered by replay.test.ts.

