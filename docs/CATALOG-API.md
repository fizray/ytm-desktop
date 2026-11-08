# Catalogue and library API contract

All routes require `X-YTM-Client: desktop`.

- `GET /api/search-history` returns a newest-first array of up to 50 successfully completed query strings. `DELETE` clears it.
- `GET /api/suggest?q=` returns a de-duplicated array of upstream suggestion strings. Query must be 1–300 characters.
- `GET /api/search?q=&kind=` remains the search endpoint and stores the query after successful service response.
- Artist navigation uses `GET /api/browse?id=<browseId>`; the page response preserves parsed shelves and continuation tokens.

Playlist CRUD/reorder and album library mutation require account service endpoints plus action tokens. Existing parsed menu actions do not currently expose a verified reusable album token, and the available test fixtures do not establish the playlist create/privacy/rename/delete/reorder request schema. Those operations are not reported as implemented by this API increment. No real account mutations were run.

Music-only matching and extra catalogue metadata are omitted where the source response does not provide a verified equivalent recording or explicit field. The app keeps the selected result in those cases.
