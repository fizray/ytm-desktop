# Remaining acceptance audit

Snapshot 2026-11-11. This is an audit inventory, not a completion claim. Tracker status is preserved. Every row needs requirement-scoped evidence before status promotion; an existing implementation or a green fixture suite alone does not prove live account/provider or hardware acceptance.

Current confirmed gap: STA-04 had artist tags but no chart. A chart is now implemented for available tags from the top five artists, with coverage and overlapping-genre disclosure. It remains CHECK; lookup coverage and live service validation remain limited. ART-04 documentation still lists unsupported Spotify/Tidal adapters and manual metered state; verify the source contracts before claiming those requirements implemented. No external service is declared blocked from documentation alone.

## Inventory

| Requirement | Tracker status | Audit action |
|---|---|---|
| CAT-04 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| CAT-05 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| CAT-06 | CHECK | Artist shelf hierarchy, scoped full-discography endpoints/params and Back implemented; parser/HTTP/UI fixtures pass. Live renderer/schema variants still require validation. |
| CAT-11 | CHECK | Home-only shelf hiding and Library independence verified by catalogue-order browser fixture; personalized account acceptance still required. |
| CAT-12 | CHECK | Actual current/next recording preparation now precedes shared/exclusive resolution and reporting. HTTP/parser and browser matches/fallback/cancellation covered; live search equivalence still requires validation. |
| CAT-13 | CHECK | Explicit release date/year, zero versus unavailable counts and separate album columns now preserved. Parser/JSON and catalogue/full-player browser regressions pass; live renderer coverage remains unverified. |
| LIB-04 | CHECK | Save/remove UI and browse-to-playlist target resolution implemented. Scoped matching readback gates confirmation; unknown/wrong-target/stale state and ambiguous target tests pass. Real header variants/account persistence remain unverified. |
| LIB-05 | CHECK | In-app create/edit/delete forms, privacy selection, unchanged unknown privacy, retained errors, confirmation, logout gate and browse-only playlist ID verified by browser fixtures. Ownership/capability parsing and real server persistence still require validation. |
| LIB-08 | CHECK | Distinct occurrence preservation, overlap merge, known-neighbor/page-boundary controls, explicit before/end API and queue separation verified. Real account persistence and edit capabilities remain unverified. |
| LIB-09 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| LIB-10 | CHECK | Library cards/rows sort; all 15 loaded cards and list/grid verified. Search/browse preserve service order. Local music/download scope still needs reconciliation with selected requirements. |
| PLY-03 | DONE | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| PLY-04 | DONE | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| PLY-06 | DONE | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| PLY-10 | DONE | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| PLY-12 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| AUD-11 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| AUD-12 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| LYR-01 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| LYR-02 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| LYR-04 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| LYR-06 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| LYR-08 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| LYR-09 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| LYR-12 | CHECK | Persistent inactive-line blur and application/system reduced motion covered by backend regression and browser computed styles; active focus exists. Exact animation/visual acceptance remains open. |
| LYR-13 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| LYR-14 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| ART-01 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| ART-02 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| ART-03 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| ART-04 | CHECK | Community Canvas capability label corrected. Metered policy blocks signature lookup/cache-miss network and active motion; cached signature remains available. Manual flag only; automatic Windows detection and Spotify/Tidal adapters not implemented. |
| ART-06 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| ART-09 | CHECK | Configured-origin signature proxy/cache/redirect/disconnect verified; PNG/SVG UI decode and SVG MIME after cache reopen pass. Live service acceptance remains unverified. |
| ART-10 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| ART-12 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| ART-15 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| ART-16 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| DWN-09 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| INT-03 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| INT-06 | CHECK | Enable/retry/durable ack plus credential-bound queue, legacy binding, held/new-send behavior, serialized config and partial disconnect verified locally. UI exposes held/cleanup state. Live account and per-play credential/eligibility policy remain open. |
| INT-07 | CHECK | Eligibility clocks, primary-artist edges and Last.fm acknowledgement/durable/session-bound queue/partial disconnect verified locally. UI exposes held entries and cleanup. Live account acceptance remains open. |
| STA-01 | DONE | Native real-reporting 7/7 proves actual local ledger persistence and pause/resume in one session; Go HTTP/store tests cover seek accounting, monotonic upsert, write failure and duplicate rejection. Account submissions remain separate requirements. |
| STA-02 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| STA-04 | CHECK | Chart source and weighted/deduplicated aggregation verified; top-five lookup coverage and live provider acceptance remain incomplete. |
| STA-06 | CHECK | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| STA-07 | DONE | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |
| RECOVERY-02 | DONE | Inspect requirement, source and relevant tests; preserve any accepted user evidence. |

## Evidence for this increment

- frontend/src/Replay.tsx: weighted chart, one contribution per normalized genre per artist, top-five scope and opt-out.
- frontend/src/replay.test.ts: aggregation with duplicate/case/empty tags and missing lookup data; 24 frontend unit tests pass.
- frontend/e2e/artwork-features.spec.ts: meter value, opt-out visibility and no extra lookup; 2/2 pass after assertions added.
- Catalogue/artwork combined UI regression before the extra assertions: 5/5 pass. No claim of a new full application suite.
- Native real-reporting smoke: artifacts/roadmap-native-2026-11-11T115821-140Z-1624.json, 7/7 pass. This is local backend reporting evidence, not genre service acceptance.

Next: complete the source/evidence audit by domain, beginning with catalogue/library scope and provider adapters. Independent work remains; the overall goal is active.

## Continuation ownership — 2026-11-11

Catalogue page requests now own their continuation requests through one AbortController lifecycle. Navigation, reload, account connection changes and accountGeneration changes abort the old owner. Main-page responses and continuation merges check owner identity and abort status; matching token strings alone no longer allow a response into a different page. Cancellation errors are ignored, while errors from a current request still reach normal error handling.

Held-response regression failed before the fix: an old search continuation entered a new search with the same token, removing its continuation button. After fix the new page remains intact and its own continuation succeeds. Stale-error case also passes (it already passed before the patch). Combined pagination/order/account-pin browser regression 7/7; frontend unit 24/24 and production build passed. This verifies fixture request ownership, not upstream token semantics or real account pagination.

Windows build and native real-reporting 7/7 passed, zero page errors. Latest build/bin/ytmusic-desktop-catalog.exe SHA256 DE233362B666B3F13360B123499E65329B2DFB5F03D1DF6C2C6CE16530E78EE9. Evidence artifacts/roadmap-native-2026-11-11T120529-496Z-24712.json. No Go source changes, no user profile/account changes. Goal active; next CAT-06 artist shelf structure and drill-down completeness audit.
