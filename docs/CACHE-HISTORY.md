# Cache and local listening history foundation

`music.DiskCache` stores complete byte ranges as atomic chunks under a caller-selected directory. `music.Resolver.SetDiskCache` enables lookup and write-through in the existing validated HTTP range relay. Cache identity uses video ID, itag, content length and MIME type across signed URL refreshes; credentials and account APIs are not stored. `Usage` reports audio/image payload bytes and configured maximum; `Clear` removes only that cache namespace. LRU eviction removes oldest chunks after a write. Short or differently sized reads are misses. GET range requests pin the active rendition during relay; writes that cannot fit without evicting pinned data are rejected, so the configured payload cap is maintained. A small `index.json` stores accepted YouTube title/artist metadata beside chunks; it contains no signed URL.

The root application creates separate audio and image namespaces under its managed data directory. Both limits are persisted in `features.json`; defaults are 512 MiB audio and 128 MiB images. `GET /api/cache` returns per-namespace usage and limits. `GET /api/cache/items` returns `{items:[{id,itag,title,artist,bytes,length,complete}]}` for audio renditions with cached bytes. `complete` is true only when every expected aligned chunk through the content length is present; it does not mean the track was downloaded as a separate task. `DELETE /api/cache?namespace=audio|images|all` clears one namespace or both; omitting the namespace retains the `all` behavior. `/api/image` caches allowlisted artwork responses (10 MiB maximum, eight second timeout).

The relay integration test serves one track through a signed URL, then seeks through a different signed URL for the same video ID/itag and confirms no second upstream byte-range request. It also confirms the full response and cached seek range match the source, the item is marked complete, and a truncated body is not indexed.

`store.ListeningHistoryStore` is a separate versioned local ledger. `Record` upserts by session ID, so playback ticks can persist accumulated heard seconds without duplicating plays. Event fields are session ID, track ID, title, artist, optional album, UTC start time and accumulated listened seconds. `Snapshot`, `Export`, and validated `Import` are available to the backend. Unsupported versions and malformed events are rejected before replacing persisted data. The caller owns the path and must keep it inside the application's managed data directory. Google history and scrobble services are independent.

Backup version 1 exports player state, listening ledger, feature settings, a separate `artworkPreferences` group stored in `artwork-preferences.json`, and up to 50 local search queries. It excludes Apple developer tokens and signature API keys. Imports validate state/history/preferences before mutation, serialize imports, hold the history and search-history locks, and write the five ordinary backup files through a constrained recovery journal. A prepared journal rolls back to the captured old files on startup; after the listening-history replacement is durably recorded as committed, startup rolls the complete new set forward. Older v1 bundles without artwork preferences or search history preserve the current local groups. Tests use isolated temporary directories; no user profile is touched.

Each replacement writes and syncs a temporary file before renaming it. On Windows the rename requests `MOVEFILE_WRITE_THROUGH`; on Unix-like systems the containing directory is synced. Windows documents that write-through requests flush rename metadata, but the operating system cannot guarantee that every filesystem, remote share, storage controller, or device cache honors it during abrupt power loss. Recovery therefore provides restart consistency when the journal and filesystem honor their documented flush behavior; it does not claim protection from hardware that lies about completed flushes or physical media failure. See Microsoft’s [MoveFileEx write-through flag](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexa) and [file caching and flush behavior](https://learn.microsoft.com/en-us/windows/win32/fileio/file-caching).

## Active cache clear and payload accounting — 2026-11-11

Clear now preserves pinned rendition directories and pin counts. Idle entries are deleted immediately; the last reader release removes retained data marked for clear. Releasing the same pin twice is harmless and cannot release another reader's pin. Usage and eviction count only .chunk payload bytes; index metadata is excluded from the configured media payload limit. Metadata still consumes a small amount of filesystem space outside that limit.

Two regressions failed before the patch and passed after: Clear while two readers pin the same rendition (including repeated release), and a complete 1 MiB rendition fitting a 1 MiB payload limit across cache reopen. The cache HTTP test also proves DELETE namespace=audio retains a pinned listing and removes it after release. Music and app suites passed uncached after the patch. Tests use isolated temporary directories, not the user cache. This is storage/API evidence, not a new long playback soak or account test.

## Playback tick deadlock and cumulative listening — 2026-11-11

Audit found tickPlayback holding b.mu and calling featureSnapshot, which locks b.mu again. A real local HTTP handler regression timed out before the fix. Preferences are now snapshotted before the session lock. The session is copied before unlocking so local-history persistence does not read a concurrently mutable playSession. ListeningHistoryStore keeps cumulative duration monotonic for the same session and rejects changes to its track/start identity.

The HTTP regression now completes and verifies one local-history event across play (5 seconds), pause (+3), resume (+0), large seek (+0), and real progress (+1), ending at 9 heard seconds. Store regression verifies an older duration update cannot reduce 20 seconds to 10. go test ./..., go vet ./... and Windows build passed.

Latest EXE build/bin/ytmusic-desktop-history.exe SHA256 A62338DEFEA36CC4F7405EA6306AF12FF3E337339117642B077E705FA09A2464. Native UI smoke 4/4, zero page errors: artifacts/roadmap-native-2026-11-11T114653-116Z-19468.json. Smoke mocks playback reporting; the real tick handler proof comes from the HTTP regression, not the smoke. QA used temporary data and no user profile/account.

Goal active. Next evidence gap: native smoke with actual backend playback start/tick/listening routes, then Replay aggregate identity/time boundary audit. Live provider/account and physical output acceptance remain outstanding.

## Native real playback reporting — 2026-11-11

frontend/e2e/roadmap-native.mjs supports YTM_TEST_REAL_REPORTING=1. Catalogue/media/preferences remain synthetic, while playback/start, playback/tick and listening use the real backend. The script uses muted 20-second Opus and a fresh artifacts profile. It checks listening during Pause/Play and reads listening-history.json from that QA profile.

First native run on the previous EXE failed: pause/resume retained 2 heard seconds instead of increasing. onPlaying returned early for an existing playID without notifying the backend that playback resumed. It now sends playing:true with the current position for an existing session. The same native reproduction passes: 2 seconds before pause, 2 while paused, 4 after resume, one session, and 4 seconds persisted to disk.

Evidence: artifacts/roadmap-native-2026-11-11T114910-107Z-22064.json, 7/7 checks and zero page errors. Earlier failure: artifacts/roadmap-native-2026-11-11T114809-313Z-13216.json. This proves real backend local-history reporting with synthetic playback; no account/provider or physical-output claim. Unit frontend 21/21 and production build passed. Go source was unchanged in this increment.

## Replay identity and time bounds — 2026-11-11

Replay now groups songs by trackId and albums by artist plus album name. Same-titled recordings no longer merge. Song/album rows and exported cards show artist labels; React row keys use the group identity. Artist grouping remains the recorded artist string, since the local ledger has no canonical artist ID.

Periods retain the existing rolling windows (7, 30, 365 days and lifetime). The lower boundary is inclusive and events after the aggregation time are excluded, including in lifetime. No calendar-week/month semantics were introduced.

Two regressions failed before and passed after: future-event exclusion/exact cutoff, and separate recordings/albums with matching titles. Frontend unit 23/23 and production build passed. Existing catalog/artwork browser cases 4/4 passed; an additional rendered identity/export case passed (two song rows, two album rows, 3 plays/2 tracks, no future song, no playback). Export artifacts/replay-identity-card.png was visually inspected and shows Artist A 2 plays and Artist B 1 play separately.

Windows EXE build/bin/ytmusic-desktop-replay.exe SHA256 E45F2F101A0B85441A308B05CF77009CFD7D8CF639D60FD75626E18EC856D8F9. Native real-reporting checks 7/7 passed, zero page errors: artifacts/roadmap-native-2026-11-11T115238-522Z-25520.json. Go source unchanged in this increment. QA used local fixtures/isolated profile, not account data or physical-output measurement.

Goal active. Remaining audits include duplicate-session validation during backup/history import, requirement coverage across CHECK items, and live provider/account/hardware acceptance.

## Duplicate-session import validation — 2026-11-11

Listening history validation now requires unique session IDs. Direct import, startup loading and backup preflight use the same validator. Identical duplicate events and conflicting tracks under one session ID are rejected; repeated plays of the same track remain valid with distinct session IDs. Invalid import leaves the current memory snapshot and file bytes unchanged. Existing files are not silently normalized or rewritten.

Fresh backup export now serializes an empty search history as [] instead of null. A new profile's export previously failed its own import preflight (search history invalid).

Three regressions failed before the fixes and passed after: direct duplicate import preserves memory/file, backup duplicate rejection preserves the entire exported snapshot despite a proposed theme change, and fresh empty-search backup round-trip. Tests use temporary directories and local HTTP handlers. No user profile or real backup file was touched.
