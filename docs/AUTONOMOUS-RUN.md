# Autonomous roadmap run — 2026-11-08

Branch: feat/remaining-roadmap. Baseline: initial checkpoint commit before workers. Root coordinates architecture, ownership, integration and final evidence. Workers own implementation and checks. No reviewer until explicit user confirmation. Real profile and credentials are excluded from QA. LIB-09 stays last.

## Queue

- [ ] 1. Batch 2: native exclusive feasibility and truthful stats contract (native_audio).
- [ ] 2. Batch 3: bounded reusable media cache, local listening history and backup schema (cache_history).
- [ ] 3. Batches 4–5: catalogue/library backend and UI integration.
- [ ] 4. Batch 6: lyrics providers/timing/seek foundation.
- [ ] 5. Batches 7–9: player modes, lyrics extensions, appearance/artwork.
- [ ] 6. Batches 10–11: crossfade/native integration and external submission/presence settings.
- [ ] 7. Batch 12: Replay, genre and export/import UI.
- [ ] 8. Batch 13: account Listen again pins, after all prior work has been attempted and checked.

## Decisions and evidence

- Preserve existing verified queue/recovery baseline in git before concurrent implementation.
- Parallelize native probe and cache/history because their owned files do not overlap.
- Native probe initially stopped on absent C++ toolchain; root rejected that as sufficient blocker because Go syscall and PowerShell Add-Type are installed. One targeted follow-up uses those existing mechanisms.

Statuses remain TODO/DOING/CHECK until implementation and relevant verification exist; a provider name or generic configurable endpoint alone is not a completed provider integration. Native probe success is not complete AUD-11 acceptance.

- Native spike commit 199bbfa: default mix 48kHz stereo 32-bit exclusive unsupported; shared fallback starts/stops. AUD-11 remains CHECK until alternate formats and real product transport work.
- Cache/history foundation commit 25dc2e6: targeted Go tests/vet pass. Cache requires stable rendition identity, active pins/image path and backend/UI integration before DWN-09 completion.
- Backend worker owns backend/model/parser and feature routes; lyrics worker owns isolated internal/lyrics package. Frontend integration waits for their concrete contracts to avoid divergent schemas.

- 013b46c adds image disk cache, separate persisted limits, synchronized preference snapshots and backup validation/rollback. Authenticated frontend image fetches now route approved artwork through cached Blob URLs (c65e276).
- Native ticket BLOCKED after three repairs at render-buffer E_INVALIDARG (93a59a5). PCM16/24/32 at44.1/48/96 initialize exclusive successfully; error is interop/render, not unsupported endpoint. No additional native repair this run.
- 9552d69 full/compact modes and fullscreen verified2 browser cases; c65e276 catalog/cache/Replay UI and one aggregation test, new management surfaces still need browser acceptance.
- Next independent tickets active: shared crossfade + UI acceptance, external submissions/presence. LIB-09 untouched and remains last.

- 0413a3f shared crossfade implemented; 5 targeted browser tests pass for new catalogue/lyrics/cache/Replay/backup surfaces. Full view still closing layout acceptance. 9f1b0a7 integration adapters/tests pass, live services remain unverified and require configuration.
- LYR extensions and integration UI active. Native remains BLOCKED; crossfade is shared-output only. Upcoming unattempted backend work: catalogue metadata/music-only, artwork/Canvas/signatures, genre lookup. LIB-09 still last.

## Resume 2026-11-09

Usage limit interrupted the prior final gates, leaving backend pin and UI regression work uncommitted. Backend pin c051df2 and recovery/carousel 4a326e8 now have targeted passing checks. Pin UI is the last implementation batch. Workspace live-stream timeout is under request/click tracing; previous full run's 35 failures include a lost Vite server and cannot be counted as 35 product defects. Native/crossfade remain blocked; crossfade is disabled. Full-language unverified changes were saved under artifacts and rolled back before this pickup. Final combined browser gate and native roadmap smoke still required after source is stable.

## Checkpoint 2026-11-09 selesai verifikasi yang memungkinkan

- UI pin akun dan autocomplete: 7ca04ce; respons lama setelah logout belum terbukti dan satu test di-skip. LIB-09 CHECK sampai account-backed validation.
- Workspace live selector e26471d; playback/seek/pause lulus 9.2s. Fixture carousel 6e54fd5; like/player/radio integration a8f0ef5; lyrics fixture pause 7ea3e04.
- Go test/vet, frontend 11 unit/build, native smoke 4/4 lulus; EXE build/bin/ytmusic-desktop-roadmap-final.exe SHA256 8044CFC0070D8B341AF69E7C898E6790CFCADD47D24311B55C833C457EF5740B. Native result artifacts/roadmap-native-2026-11-09T090057-193Z-19284.json.
- Browser run artifacts/final-playwright-complete.json: 50 pass, 3 skip, 1 failed lyrics fixture due to track change; targeted corrected case passed separately. Do not claim a single all-green suite. Crossfade tests and stale pin logout test remain skipped.
- Remaining: exclusive render failure 0x80070057; crossfade cancellation [true,false] disabled; language coverage partial; Spotify/Tidal/community motion adapters unsupported; live-account/provider checks pending; backup crash atomicity absent. These are not DONE.
