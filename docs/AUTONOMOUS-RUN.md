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
