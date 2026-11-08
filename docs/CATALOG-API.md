# Catalogue and library API contract

All routes require `X-YTM-Client: desktop`.

- `GET /api/search-history` returns a newest-first array of up to 50 successfully completed query strings. `DELETE` clears it.
- `GET /api/suggest?q=` returns a de-duplicated array of upstream suggestion strings. Query must be 1–300 characters.
- `GET /api/search?q=&kind=` remains the search endpoint and stores the query after successful service response.
- Artist navigation uses `GET /api/browse?id=<browseId>`; the page response preserves parsed shelves and continuation tokens.

- `POST /api/playlist/create` accepts `{title,description,privacy}` and returns `{playlistId}` only when the service provides an ID.
- `PATCH /api/playlist` accepts `{playlistId,title?,privacy?}`. `DELETE /api/playlist?id=` deletes a playlist. `POST /api/playlist/reorder` accepts `{playlistId,setVideoId,beforeSetVideoId}`; empty successor moves to end.
- `POST /api/album/library` accepts `{playlistId,saved}` and uses the service rating endpoint for add/remove library.

Playlist update/delete/reorder require a semantic `STATUS_SUCCEEDED` response; HTTP 200 alone is not success. Create requires a returned playlist ID. Album add/remove follows the documented `rate_playlist` request shape but the generic like endpoint response does not expose a stable success discriminator in the current API wrapper, so UI acceptance remains CHECK until account-backed response verification. No real account mutations were run.

Music-only matching and extra catalogue metadata are omitted where the source response does not provide a verified equivalent recording or explicit field. The app keeps the selected result in those cases.
