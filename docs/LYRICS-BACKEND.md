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
