# Cache and local listening history foundation

`music.DiskCache` stores complete byte ranges as atomic 1 MiB chunks under a caller-selected directory. `music.Resolver.SetDiskCache` enables lookup and write-through in the existing validated HTTP range relay. Cache identity includes the signed media URL, content length and MIME type; credentials and account APIs are not stored. `Usage` reports bytes and configured maximum; `Clear` removes entries. LRU eviction removes oldest chunks after a write. Short or differently sized reads are misses. The cache does not claim a whole track is downloaded.

The root application should create the cache under its managed data directory and pass it to the resolver. Current eviction has no active-stream pinning; wire pin leases before treating eviction of a playing track as prohibited. Cache management UI and cached-song listing remain to be integrated.

`store.ListeningHistoryStore` is a separate versioned local ledger. `Record` upserts by session ID, so playback ticks can persist accumulated heard seconds without duplicating plays. Event fields are session ID, track ID, title, artist, optional album, UTC start time and accumulated listened seconds. `Snapshot`, `Export`, and validated `Import` are available to the backend. Unsupported versions and malformed events are rejected before replacing persisted data. The caller owns the path and must keep it inside the application's managed data directory. Google history and scrobble services are independent.

This change supplies backend APIs and does not wire application lifecycle or UI. Disk cache tests and history persistence tests use temporary directories.
