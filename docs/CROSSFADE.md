# Shared output crossfade

The backend preference `crossfadeSeconds` accepts zero through twelve seconds. The frontend honors this preference and uses a warmed second audio element for the equal-power ramp. When crossfade is disabled, playback continues to use the existing shared player, including its supported MediaSource gapless route.

The browser fixture reproduced a cancellation race where the old element paused but the spare element continued playing (`audio.paused` values `[true, false]`) after Pause. The cause was a queued `timeupdate` starting another fade after Pause had canceled the current one; repeated time updates also restarted an already active fade. `startCrossfade` now requires active playback intent and reuses an existing fade. Its delayed `play()` completion also checks the captured playback generation before leaving the spare element running.

The browser handoff and Pause/Stop/seek/Next cancellation tests passed against the isolated synthetic media fixture, with both audio elements paused or the expected active element playing after each action. The six gapless checks passed, including decoder continuity, stale queue replacement, seeking at a join, and manual Next; all three repeat and shuffle checks also passed. Physical output timing and Windows mixer behavior have not been measured.
