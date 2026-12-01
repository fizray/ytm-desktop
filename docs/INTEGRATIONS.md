# External integrations

All integration routes use the desktop API headers required by `/api/*`. Status responses never include credentials. Configure credentials from the desktop app only; secrets are encrypted with Windows DPAPI in the current Windows user context.

## Scrobble eligibility

`PUT /api/preferences` persists `scrobbleMinTrackSeconds`, `scrobbleMinListenedSeconds`, `scrobbleMinPercent`, and `scrobblePrimaryArtist`. Defaults preserve the existing rule: tracks longer than 30 seconds and at least half the track listened, capped at four minutes. Additional minimum listened seconds and percentage thresholds can only raise the threshold. The primary artist option uses the first artist only when metadata contains an explicit `feat.`, `ft.`, or `featuring` marker. Paused and disabled integrations do not submit new listens.

## ListenBrainz

- `GET /api/integrations` returns `listenbrainz: {configured, paused, pending, error?}` and preference state.
- `PUT /api/integrations/listenbrainz` accepts `{ "token": "...", "enabled": true }`. Either field is optional; token is stored only through DPAPI. `enabled` is an ordinary persisted preference.
- `POST /api/integrations/listenbrainz/pause` accepts `{ "paused": true }`. While paused, no playing-now notifications or new listens are submitted. Existing pending listens remain queued and resume with bounded retries.
- `DELETE /api/integrations/listenbrainz` deletes the DPAPI token and queue, and disables the preference.

Playback start submits an optional `playing_now` event. After configured eligibility is reached, one durable queue entry per playback session is sent as `single` to `https://api.listenbrainz.org/1/submit-listens`, using `Authorization: Token …`. Playing-now payloads omit `listened_at`; single-listen payloads include it. Queue files contain only metadata, session ID, timestamp, and retry state. They contain no credentials. Retry delay is exponential and bounded to eight minutes. A paused integration does not backfill periods skipped while paused.

## Discord Rich Presence

- `PUT /api/integrations/discord` accepts `{ "enabled": true, "clientId": "application-id", "activity": "track", "showButtons": false }`.
- `GET /api/integrations` returns `discord: {configured, connected, error?}`. The application ID is not a secret and is also present in persisted preferences.

Activity values are `track`, `artist`, and `app`. The current playback quality is added to the state text when available. The client uses the local `discord-ipc-0` through `discord-ipc-9` named pipes, sends the standard version 1 handshake and `SET_ACTIVITY` RPC frame, and retries connection up to three times. Presence updates run asynchronously; IPC errors appear in status. The optional button opens the public YouTube Music track URL. Disabling the integration or quitting clears local status. No Discord IPC runs until enabled with an application ID.

## Verification limits

HTTP fixtures verify ListenBrainz request framing and acknowledgement without contacting the live service. Discord tests verify RPC framing; an installed Discord desktop client and registered application are required to verify visible presence. Credentials are not sent in tests.

## ListenBrainz enable gate, retry bounds and durable acknowledgement — 2026-11-11

All backend ListenBrainz sends now pass through current preference checks: periodic worker, shutdown worker, eligibility flush and playing-now dispatch. Disabling the feature retains existing queue entries without starting sends; pause remains enforced inside the manager. A request already in flight cannot be recalled. Re-enabling/unpausing permits pending entries to drain.

Retry delays now follow 2, 4, 8, 8… minutes instead of reaching 256 minutes. On load, legacy queue deadlines beyond eight minutes from startup are capped and the normalized deadline is persisted. The entries and attempt counts are retained.

After a successful service acknowledgement, the manager persists removal before dropping the entry from memory. If that write fails, the entry remains pending with acknowledged:true and an error. Subsequent Flush calls retry persistence without resending that entry during the process lifetime. The optional acknowledgement flag can also be retained if a later queue write succeeds. A crash before any acknowledgement/dequeue state reaches disk can still result in redelivery; this provides at-least-once delivery and does not claim exactly-once submission across crashes.

Failing-before tests showed pending dropping to zero despite a failed durable dequeue and attempt four scheduling sixteen minutes. After fixes, regressions prove retained pending state/error, no duplicate HTTP on persistence retry, recovery to an empty durable queue, eight-minute bounds through eight failures, legacy deadline persistence, and disabled/paused zero sends followed by playing-now plus queue delivery after resume. Tests use isolated profiles and a local HTTP server with fixture tokens. No live ListenBrainz account submission was performed; INT-06 remains CHECK. Frontend source is unchanged in this increment.

Build gate: go test ./..., go vet ./... and Windows GUI build pass. Binary build/bin/ytmusic-desktop-listenbrainz.exe SHA256 D6A4C0BECDF6144F9B8A301ED50BC651796925F8003D28614273AFA31901CEC6. Native real-reporting smoke 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T132635-554Z-21880.json. This isolated muted smoke verifies baseline UI/local playback reporting; the local ListenBrainz HTTP regressions establish submission behavior. No frontend source change or real service credential/account use.

## Credential-bound ListenBrainz queue — 2026-11-11

Each queued listen now carries a one-way SHA-256 fingerprint of the token active when queued. The plaintext token remains exclusively in the DPAPI secret store. Fingerprints are local queue metadata and are never included in ListenBrainz submission payloads. They identify a credential, not a verified account identity: rotating a token for the same account is also treated as a different credential.

Changing token retains old entries but holds them instead of submitting them with the new token. Flush skips held entries so new-credential listens can proceed. Restoring the original token permits its retained entries to drain. Acknowledged entries may finish local dequeue persistence without another service request. Status adds optional held as a subset of pending. The UI explains retained entries and keeps explicit Disconnect & clear queue available even if the token is already absent. No automatic queue reassignment is offered.

Legacy untagged entries bind to the credential present at load; entries without an available original credential remain unbound. That binding is persisted before a different token can be saved. If the queue write fails, token replacement fails without changing the existing secret. This prevents a restart from silently assigning legacy entries to the replacement token.

Playing-now, queued sends, token configuration and disconnect now share the send mutex. Configuration/disconnect waits for an active request to complete under the existing HTTP timeout; an old response therefore cannot overwrite a newly completed token configuration. A request already in flight is not recalled. If disconnect deletes the secret but queue clearing fails, the in-memory token is deactivated immediately and pending entries are retained with an error. The UI refreshes status after failure and leaves cleanup available; successful disconnect also updates the UI enable preference.

Failing-before regressions reproduced an old listen sent under a new credential and a deleted credential remaining active in memory after a failed queue clear. Go tests now cover hold/new-send/restart/restore-original behavior, persisted legacy binding, failed binding write preserving the secret, serialized playing-now/configure completion, and partial disconnect. Browser lifecycle cases pass 3/3 for held entries with/without a configured token and partial-disconnect recovery. Frontend unit 24/24 and production build pass. All HTTP requests and tokens are synthetic fixtures; live account acceptance remains CHECK. Per-play eligibility/credential changes and provider acceptance still require their own audit.

Final lifecycle gate: full Go tests/vet and Windows GUI build pass; browser lifecycle 3/3 plus existing integration/full-player regression 1/1 pass. Binary build/bin/ytmusic-desktop-listenbrainz-lifecycle.exe SHA256 82BAB42AD30739EC33B2FBD347CE0C3A64998F323ECB7E3262393AFF42EAD39A. Native real-reporting smoke 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T133506-681Z-6468.json. Isolated muted fixture, not a live ListenBrainz account acceptance test.

## Per-service eligibility clocks — 2026-11-11

INT-07 now uses a separate eligibility clock for Last.fm and ListenBrainz, while local listening history keeps its existing total. An interval contributes to a service only when both playback reports share an active credential and the same pause/enable revision. Changing credentials resets that service's eligibility credit. Pause/resume or disable/enable entirely between reports is detected by its revision and cannot silently credit the intervening time.

Reports do not identify exactly where a policy transition occurred inside an interval. The crossing interval is therefore not credited to the service, even if part was active. Local history still records its valid heard time. This can delay qualification by a reporting interval; it does not infer exact sub-interval playback. Existing ListenedDelta bounds remain in force. The original Last.fm start-session exclusion for disconnected/paused starts is retained. A session already accepted is not automatically submitted again after a credential change.

Queue methods return whether the session was actually accepted. Playback marks submitted only on acceptance. The manager rechecks the expected credential/revision under its queue lock, so a pause or credential change between eligibility evaluation and enqueue cannot consume the session without queuing it. Legacy callers retain the existing error-only enqueue wrappers.

ListenBrainz enable changes through integration preferences, global preferences and backup restore advance the enable revision. The policy snapshot used by tick is now read under the playback lock. Configured track-length minima can only raise the mandatory greater-than-30-second baseline; a positive value below thirty can no longer lower it. Percentage/listening-time thresholds and primary-artist behavior retain their existing contracts.

Failing-before HTTP test showed a paused ListenBrainz session marked submitted without an entry. After fixes, HTTP tests prove 90 seconds local hearing with 50 eligible service seconds for both integrations; token replacement resets credit; pause/disable cycles between reports do not backfill; active time after resume qualifies. Manager tests reject stale eligibility snapshots and accept current ones. Threshold regression covers the baseline floor. Full Go tests and go vet pass. No frontend source changed in this increment. Live service/credential and remaining primary-artist edge acceptance remain CHECK.

Final build/bin/ytmusic-desktop-scrobble-clock.exe SHA256 B4167B823E47D28E337298F1425C8A5B491A44E659B79EE724E73C4D87D53FB8. Windows GUI build passes. Native real-reporting smoke 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T134628-749Z-25968.json. Isolated muted fixture establishes baseline local playback/reporting, not live scrobble delivery.

## Primary-artist markers and Last.fm acknowledgements — 2026-11-11

The primary-artist option now selects the first explicit feat./feat/featuring/ft./ft marker in the original string, including the common parenthesized form. Matching retains original UTF-8 byte positions, so case folding cannot truncate non-ASCII artist names. Multiple markers select the earliest credit boundary. With the option disabled the input is unchanged; punctuation in names such as AC/DC and Earth, Wind & Fire is retained.

Last.fm scrobble responses are now checked against their accepted/ignored acknowledgement. A single accepted result must report accepted=1 and ignored=0. Explicit ignored codes 1–4 are terminal outcomes recorded as an error status; daily-limit code 5 is retained for retry. Missing, contradictory or unknown acknowledgements are retried instead of silently dequeuing the listen. Object and single-item-array ignored-message responses are supported. Protocol reference: [Last.fm track.scrobble documentation](https://www.last.fm/api/show/track.scrobble). These response fixtures do not prove live account acceptance.

A terminal acknowledgement now persists dequeue before removing the in-memory entry. On persistence failure, the listen stays pending with acknowledged/resultError metadata. Further flushes retry the write without repeating that request during the process lifetime. The crash-before-durable-ack redelivery limitation remains; exactly-once delivery is not promised. Generic HTTP/service errors retain the existing retry policy.

Failing-before tests reproduced three artist errors (later marker chosen, İsim truncated, parenthesized marker missed), lost queue entries after an empty acknowledgement, and memory dequeue despite failed persistence. After fixes, artist regressions pass; queue tests cover missing acknowledgement, daily-limit retry, accepted numeric/string counts, explicit ignored object/array outcomes and durable dequeue without in-process resend. Existing per-service eligibility regressions pass with complete acknowledgement fixtures. No frontend source changed. Last.fm queued credential binding and partial-disconnect lifecycle remain separate open audit items.

Final gate: full Go tests, go vet and Windows GUI build pass. Binary build/bin/ytmusic-desktop-lastfm-queue.exe SHA256 1C291D9A5D8B7EC6F97FD9D8DB56D561959D230566A46D1BC63BADC827D01F5A. Native real-reporting smoke 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T135321-436Z-13744.json. Local HTTP transport fixtures establish Last.fm acknowledgement behavior; the isolated muted native smoke establishes baseline local playback/reporting. No live Last.fm write or user profile changes were performed.

## Last.fm session-bound queue and partial disconnect — 2026-11-11

Each pending scrobble now carries a SHA-256 fingerprint of its application key and session key. Session keys/shared secrets remain in DPAPI; the fingerprint is local queue metadata and is not sent in scrobble parameters. A replacement session cannot submit entries owned by the previous credential. Flush skips held entries so current-session entries can progress. Status adds optional held within pending, and matching original credentials can drain their retained entries after reload. This is credential isolation, not automatic reassignment based on matching usernames.

Legacy untagged entries bind to the credential present at load. If no original session exists they remain unbound. Before auth completion commits a replacement session, the current pending bindings must persist successfully. A failed binding write leaves the original credential unchanged. The existing legacy-metadata test now exercises a real on-disk old queue and reload rather than directly replacing the private in-memory slice.

Auth begin/completion, now-playing, flush and disconnect share send serialization. Completion uses the current config when committing, preserving a pause change made while the auth request was active. After Disconnect durably removes the session, the in-memory session/token are immediately deactivated even if queue clearing fails; remaining entries and an error remain available for recovery. A request already in flight is not recalled.

Last.fm settings show held entries and keep explicit queue cleanup available when disconnected but pending data exists. Disconnect refreshes status even on failure so stale connected state does not hide the recovery action. Both Indonesian and English text are supplied.

Failing-before tests reproduced active memory credentials after durable session removal and an old scrobble delivered under a replacement session. Tests now cover hold/new-send/reload/original-session recovery, failed binding write preserving the secret, no raw session in queue, concurrent pause preservation and zero dispatch after partial disconnect. Browser Last.fm/ListenBrainz lifecycle regression passes 5/5, including cleanup retry while disconnected. Frontend unit 24/24 and production build pass. All credentials/HTTP responses are fixtures in isolated profiles; live account lifecycle acceptance remains open.

Last.fm lifecycle final gate: full Go tests/vet and Windows GUI build pass. Binary build/bin/ytmusic-desktop-lastfm-lifecycle.exe SHA256 802E64DE3CBE5BCD3F8F04F1A29F8605594A42C20C721E3175D077BF7F552A53. Native real-reporting smoke 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T140218-330Z-26060.json. Isolated muted smoke verifies baseline local UI/playback reporting. Account/session lifecycle is proved with intercepted HTTP and fixture secrets, not real Last.fm grants or submissions.
