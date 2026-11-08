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
