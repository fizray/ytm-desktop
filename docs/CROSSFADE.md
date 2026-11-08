# Shared output crossfade

The player preference `crossfadeSeconds` accepts zero through twelve seconds and is persisted through `PUT /api/preferences`. Zero keeps the existing single-element WebM/Opus MediaSource path where supported. A positive duration disables that single-decoder path and uses the already-warmed second HTML audio element. Both elements use WebView's shared default output.

At the end of the current track, the app starts the next element and applies equal-power cosine/sine volume curves. The queue index, stream details, and playback reporting move to the next item after the fade. Pause, stop, queue replacement, seek, and volume changes cancel an in-progress fade and pause the spare element. There is no output-device or exclusive-mode selection in this implementation.

`frontend/e2e/crossfade.spec.ts` uses the local synthetic Opus fixture. It checks that the crossfade preference selects the two-element route, the next item becomes active, playback reporting starts the next session, and the previous element is paused. This is browser fixture evidence; it does not measure physical output timing or sample-accurate Windows mixer behavior.
