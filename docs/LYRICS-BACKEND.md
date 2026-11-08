# Lyrics backend foundation

`internal/lyrics` exposes normalized `Document`, timed `Line`, timed `Word`, provider `Status`, a prioritized `Service`, an LRCLIB adapter, and an injected plain YouTube Music adapter. The service applies per-provider timeouts, supports request cancellation and manual provider selection, skips disabled providers, reports failure states, and caches successful results in memory by track identity.

LRCLIB uses its documented `GET /api/get` query (`track_name`, `artist_name`, optional `album_name` and `duration`) and returns plain and synced lyrics. Enhanced LRC word stamps are retained as word start offsets. Plain YouTube Music lyrics require the app to supply a fetch callback; this package does not claim a live YTM adapter until a verified browse ID flow is wired.

Embedded reader accepts bounded `.lrc` and `.txt` files only. ID3 USLT/SYLT extraction is not implemented. Translation, romanization, persistent caching, UI integration, seek, and provider ordering settings persistence remain open work. Word timing exists only when the provider supplies it; line timing cannot be inferred as word timing.

Validation: `go test ./internal/lyrics`. HTTP behavior is tested against a local fixture; external LRCLIB availability is not asserted.
