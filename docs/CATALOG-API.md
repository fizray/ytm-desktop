# Catalogue and library API contract

All routes require `X-YTM-Client: desktop`.

- `GET /api/search-history` returns a newest-first array of up to 50 successfully completed query strings. `DELETE` clears it.
- `GET /api/suggest?q=` returns a de-duplicated array of upstream suggestion strings. Query must be 1–300 characters.
- `GET /api/search?q=&kind=` remains the search endpoint and stores the query after successful service response.
- Artist navigation uses `GET /api/browse?id=<browseId>`; the page response preserves parsed shelves and continuation tokens.

- `POST /api/playlist/create` accepts `{title,description,privacy}` and returns `{playlistId}` only when the service provides an ID.
- `PATCH /api/playlist` accepts `{playlistId,title?,privacy?}`. `DELETE /api/playlist?id=` deletes a playlist. `POST /api/playlist/reorder` requires `{playlistId,setVideoId,beforeSetVideoId}` with an explicitly supplied successor; an explicit empty string moves to end. Missing, self-target and malformed occurrence tokens are rejected before network access.
- `POST /api/album/library` accepts `{browseId?,playlistId?,saved}` with an explicit boolean saved. MPRE browse IDs are resolved to the scoped album-header playlist target before save/remove. The response separates accepted from confirmed; saved is returned only after matching readback.

Playlist update/delete/reorder require a semantic `STATUS_SUCCEEDED` response; HTTP 200 alone is not success. Create requires a returned playlist ID. Album add/remove uses a subsequent scoped album-header readback to confirm the requested state for the same playlist target. Generic mutation responses alone cannot confirm saved state; unavailable or mismatched readback returns accepted:true,confirmed:false. Live account acceptance remains CHECK. No real account mutations were run.

Music-only matching and extra catalogue metadata are omitted where the source response does not provide a verified equivalent recording or explicit field. The app keeps the selected result in those cases.

## Catalogue order and complete loaded shelves — 2026-11-11

Sorting now applies only to Library, across both rows and shelf cards. Search relevance and playlist/album order follow the service response. Non-Home shelves render every loaded item rather than truncating at twelve; the service continuation control still governs loading more data. Home-hidden shelf preferences apply only on Home, so a same-named Library shelf remains visible. Local music/download scanners remain outside this change.

Search-order regression failed before the patch (A second, Collection, Z first) and passed afterward. Library fixture verifies all 15 loaded cards, title order, list/grid switch and independence from Home-hidden shelf names. Initial Library test setup used a wrong route and omitted the pins fixture; corrected before final verification. Combined catalogue/order/carousel browser tests 8/8, frontend unit 24/24, production build and Windows build passed.

Latest EXE build/bin/ytmusic-desktop-catalog.exe SHA256 C03BFEB6E8B8FA01F6055611EAFC93A1A97771066994DF507C77B7A36EF0BFD4. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T120234-091Z-18516.json. Go source unchanged; account/mutation/provider acceptance remains unverified. Goal active. Next catalogue audit: continuation response ownership and artist page shelf completeness.

## Continuation ownership — 2026-11-11

Catalogue page requests now own their continuation requests through one AbortController lifecycle. Navigation, reload, account connection changes and accountGeneration changes abort the old owner. Main-page responses and continuation merges check owner identity and abort status; matching token strings alone no longer allow a response into a different page. Cancellation errors are ignored, while errors from a current request still reach normal error handling.

Held-response regression failed before the fix: an old search continuation entered a new search with the same token, removing its continuation button. After fix the new page remains intact and its own continuation succeeds. Stale-error case also passes (it already passed before the patch). Combined pagination/order/account-pin browser regression 7/7; frontend unit 24/24 and production build passed. This verifies fixture request ownership, not upstream token semantics or real account pagination.

Windows build and native real-reporting 7/7 passed, zero page errors. Latest build/bin/ytmusic-desktop-catalog.exe SHA256 DE233362B666B3F13360B123499E65329B2DFB5F03D1DF6C2C6CE16530E78EE9. Evidence artifacts/roadmap-native-2026-11-11T120529-496Z-24712.json. No Go source changes, no user profile/account changes. Goal active; next CAT-06 artist shelf structure and drill-down completeness audit.

## Artist shelves and full-discography navigation — 2026-11-11

Shelf responses now preserve optional browseId and params from the shelf header more-content button, bottom endpoint or title link. Extraction is scoped to header/title endpoints; it does not use the first album's navigation as a shelf destination. Browse accepts bounded params and forwards the decoded value unchanged to the service.

Artist navigation retains item kind; UC-prefixed browse IDs are also treated as artist pages. Artist pages preserve song/album/single shelf headings, render song-only shelves as rows and release shelves as cards. Lihat semua appears only for a supplied shelf browse endpoint and carries its params through navigation/back. All loaded releases remain visible, including more than twelve. Empty navigable shelves remain available rather than becoming a generic empty page.

Parser fixture verifies shelf endpoint/params remain separate from album endpoint. HTTP fixture verifies params containing +/= survive URL decoding and upstream forwarding. Browser verifies Top songs/Albums/Singles and EPs, 15 album cards plus one single, drill-down params and Back without starting playback. Combined artist/order/pagination tests 5/5; targeted visual rerun 1/1. Screenshot artifacts/artist-shelves.png inspected. These are synthetic renderer fixtures; upstream schema/live artist acceptance remains CHECK.

Frontend unit 24/24, production build, go test ./..., go vet ./... and Windows build passed. Latest EXE build/bin/ytmusic-desktop-catalog.exe SHA256 3292EAAA2507547300DB94021CD95009DF352C8D99BBBB50D0CA2BD20E71C7D3. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T120907-813Z-20700.json. No real profile/account changed. Goal active; remaining provider/metered and account/hardware acceptance needs work.

## Prepare the actual music-only recording — 2026-11-11

POST /api/playback/prepare accepts a song item and returns {item,matched}. With musicOnly enabled for OMV/UGC, it searches song results under a five-second deadline and applies the existing title/artist, optional album and available-duration checks. No match or lookup failure retains the original. Preparation creates no playback session. POST /api/playback/start now reports exactly the supplied recording; it no longer silently substitutes reporting metadata after the stream has started.

The frontend prepares the current and next effective queue items before shared resolution, native exclusive start or preload. Matched items replace queue identity/metadata while preserving manual/recommendation/shuffle flags. Failed matches are remembered for the account generation during the session. Pause, selection changes, preference changes, account changes and unmount abort preparation ownership; stale results cannot replace a new selection. Preparation of the next track also wakes preload when no match leaves its ID unchanged.

Music-video detection distinguishes OMV/UGC from ATV; hiding videos no longer hides audio tracks merely because their enum contains MUSIC_VIDEO_TYPE. Recording comparison retains Unicode letters/numbers so identical Japanese, Korean and other non-Latin metadata can match, and different non-Latin albums remain distinct.

Changing recording during active exclusive playback waits for the old pause before starting the new stream. Native status polling ignores pending starts and responses for an earlier source, preventing a duplicate report during this handoff.

Failing-before browser evidence: the resolver/reporting path used gapless___A instead of prepared audio_____A and never requested preparation. Backend HTTP regression verifies preference-off skip, the actual search/parser match, invalid IDs and exact reporting identity without another search. Browser fixtures cover matches and fallback, next preload, manual flag preservation, pause/selection cancellation and exclusive source selection. Availability and recording equivalence from real YouTube Music search remain unverified; CAT-12 stays CHECK.

Validation for recording preparation: final music-only/native browser run 9/9 passes; earlier gapless cases 7/7 passed in this batch. The cancellation test initially attempted a song hidden behind the full player; it was corrected to navigate back to browsing. The exclusive-change test then exposed duplicate reporting while old status remained playing; the source/pending guard fixed that regression. Frontend unit 24/24, production build, go test ./..., go vet ./... and Windows GUI build pass.

Final binary build/bin/ytmusic-desktop-music-only.exe SHA256 8822E797F70237AB5A1F16F0E287A9A064ECD096873042BCD63E71DE4E4288F8. Final native real-reporting smoke 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T125244-966Z-17332.json. The smoke uses isolated muted fixtures and confirms baseline shared UI/reporting; real music-only search and physical exclusive output remain CHECK.

## Available release metadata and counts — 2026-11-11

CAT-13 now preserves explicit releaseDate/releaseDateText strings as well as renderer text objects, with explicit date fields preferred over year-only fields. Numeric year values are accepted. The UI displays the supplied release date before falling back to year, in both catalogue rows and the full player. It preserves the source label rather than inferring a missing date.

View/like/comment counts are optional numbers in JSON. The Go model now distinguishes an absent count from an explicit zero: known zero is serialized as 0 and displayed; unavailable, negative and unparseable counts remain absent. Existing numeric JSON remains compatible. Existing K/M/B parsing is retained; this is not a new locale-aware count parser.

Responsive song rows also read artist/album navigation runs from metadata columns after the title. Album links in a separate column are no longer dropped, and they do not affect the primary song ID/kind.

Failing-before Go regressions demonstrated a full date reduced to its year with all zero counts omitted, and an album missing from a separate column. After the changes, parser/JSON regressions pass for explicit dates, numeric year, text runs, date precedence, known zero and missing/invalid counts, separate album column and unchanged song identity. The first browser fixture incorrectly expected Home to render flat items; it was corrected to use Search. Final metadata/music-only browser regression passes 6/6, checking date, album, visible zero and omitted unavailable comment count. Frontend unit tests pass 24/24 and production build passes. Real catalogue renderer coverage remains CHECK.

Final metadata gate: go test ./..., go vet ./... and Windows GUI build pass. Binary build/bin/ytmusic-desktop-metadata.exe SHA256 40EED779FF46987DDD7A33A1C67F47A113CD9EEE53C83A7D7A48588BFD34CDA7. Native WebView2 real-reporting smoke 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T125837-287Z-13388.json. Isolated profile and muted loopback fixture; this proves baseline native UI/local reporting, not real catalogue fields or physical output.

## In-app playlist editor — 2026-11-11

PlaylistEditor replaces prompt-based rename/privacy and confirm-based delete with create/edit/delete forms. Creation includes name, optional description and Private/Unlisted/Public privacy. Edit initializes the existing title and leaves unknown privacy unchanged unless the user selects a value; an omitted privacy field is sent for rename-only edits. Delete shows the target title and requires its own confirmation button. Controls and closing are disabled while a mutation is pending; a request guard prevents duplicate submits. Rejected requests retain values and display the returned error inside the form.

App integration disables mutations while disconnected/expired/switching accounts, closes the editor on account generation/name changes and ignores results after editor unmount. Playlist menu targets use a supplied playlistId or a VL browseId, allowing a browse-only playlist card to reach the API. This does not establish ownership: the service remains the authority, and source capability/ownership parsing still requires audit. The editor cannot promise that every Library playlist is editable.

Both Indonesian and English labels are supplied. Browser regression failed before implementation because creation had no description/privacy form. Final editor/catalogue-order regression passes 5/5, covering public creation and retry with retained input, rename without resetting unknown privacy, unlisted edit, cancel/confirm delete, browse-only ID, Library refresh, no playback starts and logged-out create. Frontend unit 24/24 and production build pass. Screenshot artifacts/playlist-editor-form.png inspected: fields, labels and actions are readable and contained in the dialog. Account mutations were mocked; real owner permissions and persisted server state remain unverified, so LIB-05 stays CHECK.

Playlist editor build gate: go test ./..., go vet ./... and Windows GUI build pass. Binary build/bin/ytmusic-desktop-playlists.exe SHA256 31744AB6E25B411AD643A9E0C2A4508E3772736E4D59D0BBA9788F0C970781E8. Native WebView2 real-reporting smoke 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T130508-363Z-11896.json. This isolated muted smoke proves baseline UI/local playback reporting; playlist service writes are covered only by mocked browser responses in this increment.

## Album save/remove and readback — 2026-11-11

LIB-04 now exposes both save and remove. Album menus prefer known librarySaved state, retain false as a known value, and offer either operation when state is unknown. Controls require the connected account and a playlist or MPRE browse target. Confirmed changes update the visible state and reload the catalogue. Accepted requests with unavailable/unmatched readback show a warning instead of claiming success. Account changes clear overrides and stale responses cannot update the next account's album state.

The backend no longer treats an MPRE browse ID as a playlist ID. With browseId supplied, it reads the album header under a shared 15-second deadline and obtains the playlist target from likeEndpoint metadata. It supports musicDetailHeaderRenderer and musicResponsiveHeaderRenderer; it never derives the album target from song rows. Ambiguous header metadata does not supply a target. Explicit supplied playlistId remains supported, but MPRE IDs in that field and missing saved are rejected before network access. Save/remove uses the corresponding like endpoint, then reads the header again. confirmed:true and saved are returned only if target identity and desired state both match. A failed/unknown/stale readback leaves confirmed:false. No automatic mutation retry is added.

Album card parsing reads playlist target and optional librarySaved from its scoped menu. Status comes from the same target's toggle metadata; an unrelated likeStatus is not accepted as current album state. The wire representation preserves false and omits unknown state.

Failing-before HTTP regression returned 400 for a browse-only album. After implementation, it proves browse → save/remove → browse with the correct playlist target. Other Go tests cover explicit raw MPRE rejection, missing saved, unknown readback, unchanged state, another target, card/header scoping, false serialization and ambiguous targets. Browser album/playlist regression passes 5/5: save/remove payloads, refreshed menu state, accepted-but-unconfirmed warning, existing playlist forms and no playback starts. The first album browser fixture omitted Listen again pins and was corrected before this passing run. Frontend unit 24/24 and production build pass. No real account write was performed; LIB-04 remains CHECK for live header variants and persisted account state.

Album build gate: full Go tests, go vet and Windows GUI build pass. Final build/bin/ytmusic-desktop-albums.exe SHA256 F68EA5DD5DBD1FFBBA0859900D888505FD10DF6128C45DA25909A4A13912BD35. Native real-reporting smoke 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T131354-809Z-13124.json. Isolated muted fixture; this smoke verifies baseline UI/local reporting and does not submit real album library changes.

## Playlist occurrence order and page boundaries — 2026-11-11

LIB-08 preserves distinct occurrences of the same song. ParsePage includes setVideoId in its deduplication identity when available; distinct occurrence IDs no longer collapse into one flat-page item. Continuation appends discard repeated copies of an existing occurrence while retaining the same video ID with a different occurrence ID.

Move-up/down uses occurrence tokens, not video IDs. Down moves before the item two positions later; only at a known complete end does it send an explicit empty successor. If continuation exists and that successor is not loaded, or a required neighbor lacks its token, the control stays disabled. A load-more hint explains the page-boundary case. After more rows load, the normal action becomes available. Up also requires the actual previous occurrence token. These controls appear only on playlist browse rows, not queue rows, and require the connected non-expired/non-switching account. Local queue reorder remains separate. Ownership/capability detection remains an open requirement.

The backend requires beforeSetVideoId to be present, rejects self-targets and empty/whitespace/control/oversized moving tokens, and validates a non-empty successor. An explicit empty successor retains the intentional move-to-end contract. HTTP 200 with STATUS_FAILED remains an error; only STATUS_SUCCEEDED is accepted.

Failing-before evidence: parser regression collapsed two occurrences into one; browser regression found down enabled at an unknown pagination successor; HTTP regression accepted an omitted successor and reached the service. After fixes, Go parser and request-shape regressions pass, covering duplicate identity, explicit before/end payloads and semantic failure. Browser ordering/pagination/editor regression passes 6/6: overlap removal, loaded-boundary protection, exact duplicate occurrence token, down/up/end ordering after reload, queue/account action separation, stale continuation ownership and existing forms. Frontend unit 24/24, production build, full Go tests/vet and Windows GUI build pass.

Final build/bin/ytmusic-desktop-playlist-order.exe SHA256 263DE55A70C984B1E211014F69C8EAE4060560B200ED73DD5B94E42C01EDE5AE. Native real-reporting smoke 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T132053-358Z-14680.json. This uses isolated muted fixtures and verifies baseline native UI/local reporting. Real account ordering persistence and permission handling remain CHECK.
