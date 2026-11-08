# Shared output crossfade

The backend preference `crossfadeSeconds` accepts zero through twelve seconds. The frontend currently forces its runtime value to zero and keeps crossfade controls unavailable because cancellation is not reliable yet. The active playback path therefore uses the existing shared player, including its supported MediaSource gapless route.

The equal-power ramp prototype remains in source but is not activated. A browser fixture reproduced a cancellation race where the old element paused but the spare element continued playing (`audio.paused` values `[true, false]`) after Pause. Stop showed the same fixture failure. Crossfade must stay disabled until that handoff race is fixed and proven.

`frontend/e2e/crossfade.spec.ts` and the cancellation case in `frontend/e2e/extended-features.spec.ts` remain skipped with the reproduced issue in the skip reason. There is no physical output timing or Windows mixer evidence for crossfade.
