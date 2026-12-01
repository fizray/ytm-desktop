# Lyrics backend API

All routes use the desktop API request headers. Lyrics timestamps are Go `time.Duration` JSON values, encoded in nanoseconds; clients should divide by `1e9` for seconds.

## Provider preferences

- `GET /api/lyrics/preferences` returns `{providers, disabled, preferWords, offsetSeconds, translation, romanization}`. Secret keys are never included.
- `PUT /api/lyrics/preferences` accepts `{ "providers": ["lrclib", "youtube-music"], "disabled": {}, "preferWords": false, "offsetSeconds": 0 }`. Provider IDs are validated, order is respected, and preference changes invalidate the in-memory lyrics cache. `preferWords` continues through providers until it finds word-timed lines, then falls back to the first plain/synced result. Offset applies to line and word timestamps and clamps below-zero values to zero.

`GET /api/lyrics?id=&title=&artist=&album=&duration=&provider=` uses LRCLIB and YouTube Music. The YouTube Music adapter reads the lyrics tab `browseId` from `next`, calls `browse` with it, and extracts the description shelf. `provider` explicitly selects one provider, including one disabled in automatic order.

## Embedded lyrics import

`POST /api/lyrics/import?filename=song.mp3` accepts raw file bytes, up to 16 MiB. `X-Filename` can supply the name instead. The server reads no filesystem path from the request. It extracts ID3v2.3/v2.4 `USLT` and `SYLT` frames, or accepts `.lrc` and `.txt` bytes. The response is a lyrics document. ID3 compressed/encrypted frames and ID3v2.2 are not supported.

## Translation

`PUT /api/lyrics/translation` accepts `{ "baseUrl": "http://localhost:5000", "target": "id", "apiKey": "optional" }`. The API key is stored with Windows DPAPI; the URL and language are ordinary preferences. HTTPS is required for remote hosts; HTTP is accepted only for loopback. LibreTranslate's [documented JSON `POST /translate` contract](https://github.com/LibreTranslate/LibreTranslate/blob/main/_autodocs/endpoints.md) is used (`q`, `source:auto`, `target`, `format:text`, optional `api_key`; response `translatedText`). `DELETE /api/lyrics/translation` removes the key and disables translation.

`POST /api/lyrics/translate` accepts `{ "id", "title", "artist", "album", "duration", "provider" }`. It looks up the source document, translates each line with a 12-second per-request HTTP timeout and 30-second overall timeout, and returns `{document, translationLines, target}`. `translationLines` retain original `start` values. Up to 100 synced lines are translated. Identical text/target translations are cached in memory; credentials and translated cache are not included in backup.

Translation is reported unconfigured until a URL and target language are saved. A key is optional for self-hosted LibreTranslate servers that do not require one.

## Romanization

There is no built-in converter that can safely romanize every script, so the app does not fake one by removing non-Latin text. `PUT /api/lyrics/romanization` configures a user-operated or trusted HTTPS service with `{ "baseUrl", "language", "apiKey" }`; its key is DPAPI-protected. The service must accept `POST {baseUrl}/romanize` with `{ "text", "language", "apiKey" }` and return `{ "romanizedText": "..." }`. `POST /api/lyrics/romanize` accepts `{ "text", "language" }`, has a 10-second timeout, and returns an explicit unavailable status until configured. `DELETE /api/lyrics/romanization` removes its key and settings. The external service's transliteration quality and retention policy are operator-controlled.

## Verification

HTTP fixtures cover LibreTranslate JSON, cache reuse, and the YouTube Music `next` → lyrics browse flow. ID3 fixtures cover unsynchronized and synchronized lyric frames, the import size bound, and LRC fallback. Live YouTube Music account behavior and configured translation/romanization servers are not exercised.

## Follow the app language — 2026-11-11

Translation configuration accepts target ui to follow the app language at request time. The backend resolves ui to its current language snapshot (id or en); unsupported UI languages return 400. A manual target is used unchanged. The response reports the resolved target. Each request retains its initial language, so changing UI language cannot mix targets within one document.

PUT /api/lyrics/translation now preserves the stored key when apiKey is omitted. An explicitly supplied empty string still removes the key. The UI omits an empty key input when saving endpoint/target changes. No key is returned by preferences. The lyrics settings switch persists target ui and disables the manual target input while enabled. Language changes abort pending panel translation and clear its displayed result.

Verification: Go HTTP integration test exercises ui/id, ui/en, manual fr and retained fixture key against a local translation server. Browser combined lyrics-races/extended-features/language: 7/7 passed. Tests include follow-mode reload, manual override, no key resubmission, no playback start, import races and plain translation visibility. Frontend unit tests 21/21 and production build passed. This does not prove a live third-party translation service.

## External romanization panel — 2026-11-11

RomanizationPanel exposes service URL, source language, masked key setup, disconnect, on-demand conversion and a separate visibility switch. Key input is cleared after save/failure and omitted when editing an existing configuration without a new key. Backend PUT preserves an omitted key, validates supplied key size/newlines and keeps DELETE as disconnect. Credentials remain in the backend secret store and are absent from preferences.

Conversion uses the actual current lyric document, including imported and plain lyrics. It sends at most 100 lines sequentially with a 30-second overall deadline; each backend call has a 10-second timeout and 5000-byte input bound. Completed results retain line indices and source seek timestamps/offset. The original lyrics remain visible; no external word alignment is inferred. Toggle visibility reuses the in-memory result. Source changes and unmount cancel outstanding conversion and discard stale output/errors. Kana conversion remains a separate local action.

Two browser cases prove configuration/key clearing and omission, Korean payload, seek at source timestamp, visibility without extra requests, and stale response rejection after provider change. Combined romanization/lyrics/language regressions: 9/9 passed. Backend local HTTP fixture proves /romanize payload, retained key across config edit, no secret in preferences, and unavailable status after disconnect. Frontend unit 21/21, production build and go test ./... passed. These checks do not prove the quality/availability of a user-configured external service.

## Translate the displayed document — 2026-11-11

POST /api/lyrics/translate accepts optional source:{plain,lines:[{start,text}]}. With source present, translation uses this document and bypasses provider lookup. The panel always sends its currently displayed source, so imported lyrics cannot be translated from unrelated provider text. Word timing metadata is omitted from the request; returned translation lines retain source start timestamps. Requests without source retain the provider-lookup contract.

Source is bounded to 100 lines, 5000 bytes per line and 500000 plain bytes. Negative starts and oversized lines are rejected before translation calls. Existing request body and 30-second deadlines remain in force. UI stale-request cancellation remains unchanged.

Go HTTP test failed before implementation and passed after: plain/imported timed text bypasses lookup, timestamps are preserved, invalid source cannot reach the translation server. Browser regression confirms actual imported text is sent, words excluded, translation rendered and playback not started. Combined lyric/romanization browser regressions 9/9; frontend unit 21/21 and production build passed. Live translation service quality remains unverified.

## Inactive blur and reduced motion — 2026-11-11

The lyrics panel exposes a persistent Blur inactive lyric lines switch (Indonesian and English). New profiles and existing feature files without the new field retain the previous enabled default. GET/PUT /api/lyrics/preferences includes blurInactive; PUT accepts an optional boolean so older clients preserve the saved choice. Global preferences also preserve lyricsBlurInactive when omitted. This setting is stored in features.json.

Application reduced motion and the operating system prefers-reduced-motion setting override blur and active-line scaling. Existing reduced-motion scrolling behavior is retained. Disabling reduced motion restores the saved blur choice.

Verification: backend regression covers the default, disabling blur, updates from older clients and reopening the isolated profile. Browser lyric regressions pass 8/8, including computed filter/transform checks, reload persistence, app/system reduced motion, imports and translation cancellation. Frontend unit tests pass 24/24 and the production build passes. These checks establish the controls and rendering behavior; they do not certify an exact visual match to Apple Music or live provider content.
