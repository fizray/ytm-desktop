# Frontend feature integration checkpoint

The frontend now loads and saves the versioned `/api/preferences` document. It exposes player mode, theme, font, reduced motion, video hiding and music-only preference controls. Hidden shelves are filtered using shelf title because current catalog items do not have a stable shelf ID in the frontend model. Video/music-only filtering currently uses title text and must be replaced by a backend item classification before it is accepted as reliable.

The player bar opens a lyrics modal. It calls `GET /api/lyrics` for the selected track, cancels stale requests on track/provider changes, displays line and provider supplied word timings, highlights the active line/word, seeks from a selected line, adjusts timing offset, shows provider results and falls back to plain lyrics. Romanization control reports unavailable until a real adapter exists. UI accepts Go duration nanoseconds.

Validation: frontend TypeScript build and unit suite pass. Account playlist/album writes remain absent because the backend does not expose verified mutation routes. Typeahead/search history, artist page composition, lyrics translation/romanization, full/compact layout differences, fullscreen and language translation remain unfinished.
