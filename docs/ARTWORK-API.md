# Artwork and genre API

## Artwork lookup

`GET /api/artwork?id=&title=&artist=&album=&duration=&kind=&thumbnail=` returns `{result, statuses, fallbackThumbnail}`. `kind=artist` requests artist artwork and metadata. `result` can include `albumArtworkUrl`, `albumUrl`, `artistArtworkUrl`, `artistLogoUrl`, `motionUrl`, `motionStatus` (`available` or `unavailable` for a successful public artist page lookup), `artistUrl`, `signatureUrl`, `releaseDate`, `year`, `genres`, and `colors`. The selected original YouTube Music thumbnail remains the fallback when no provider matches.

Provider order and metered behavior use `GET /api/artwork/preferences` and `PUT /api/artwork/preferences`:

```json
{
  "providers": ["apple-music", "itunes", "spotify", "tidal", "community"],
  "disabled": {},
  "disableOnMetered": true,
  "metered": false,
  "storefront": "us",
  "genreEnabled": false
}
```

The API applies this metered flag as an explicit preference. Automatic Windows connection-cost detection is not wired yet; clients must provide the current state. When both fields are true, external artwork providers are skipped and the caller keeps its existing thumbnail.

### Active and unavailable sources

- **Apple public artist page** is fetched without a developer token. The iTunes artist search supplies an exact-name artist link; the `music.apple.com` page's embedded `serialized-server-data` supplies the hero, optional logo, colors, and optional artist motion clip. This page format is not a published API, so missing or changed page data becomes an explicit provider failure and the existing thumbnail remains the fallback. Page bodies are capped at 4 MiB, redirects stay on HTTPS `music.apple.com`, and artwork is requested at up to a 1200 px hero edge or 1000 px logo edge, further capped by Apple's embedded source dimensions and kept at original aspect ratio. Apple motion URLs are surfaced as `motionUrl` only when HTTPS and Apple-hosted; `motionStatus` distinguishes an absent clip after a successful parse. There is no automatic video download or Windows metered-connection detection. The client must set `metered` in preferences to prevent external artwork requests.
- **Apple Music API** matches title, artist, album, and duration before returning catalog art, release date, genres, artist artwork, and color attributes when present. Configure a developer token with `PUT /api/artwork/apple-music` body `{ "developerToken": "…", "storefront": "us" }`; DPAPI stores the token. The catalog search uses Apple’s `/v1/catalog/{storefront}/search` and the documented Bearer token. Artwork URLs are expanded only when they contain Apple’s literal `{w}x{h}` placeholders; the requested edge is capped at 1200 px and at the width/height in the response. Apple’s documented artwork templates and authorization are described in [Artwork](https://developer.apple.com/documentation/applemusicapi/artwork) and [Generating Developer Tokens](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens).
- **iTunes Search API** is a no-token album-art fallback. It requires exact normalized title and artist, matching album when both sides provide one, and duration within a small tolerance. It returns the exact `artworkUrl100` image path from the result; the backend changes HTTP to HTTPS only on Apple’s `mzstatic.com` host and does not increase the image path size. Apple’s archived [Search API result fields](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/UnderstandingSearchResults.html) document `artworkUrl100`, `trackTimeMillis`, and `releaseDate`.
- **Community Canvas** reads the public `canvas.json` manifest and returns a motion URL only when the normalized song title and artist match exactly; album names must also match when both the query and manifest include one. Manifest and clip checks are bounded, use HTTPS public hosts, and cache successful data for 30 minutes. The service can combine a catalog provider's matched static artwork with a later prioritized motion result. The provider registry includes Community Canvas automatically; it is queried only when `community` appears in provider priority and is not disabled or blocked by the metered preference. This source is community-maintained and may not cover a requested track.
- **Spotify** and **Tidal** return explicit `unsupported` status until supported provider APIs are configured. No private token extraction or fabricated Canvas assets are used.

The artwork image proxy accepts HTTPS image URLs only on YouTube image hosts and `mzstatic.com`/subdomains; every redirect is checked again. Image bodies remain bounded to 10 MiB.

## Signatures

`PUT /api/artwork/signature` accepts `{ "baseUrl": "https://signature.example/api", "apiKey": "optional" }`; the API key is DPAPI-protected. The adapter calls `GET {baseUrl}/signature?artist=…`, adds `Authorization: Bearer …` when configured, and expects `{ "signatureUrl": "https://signature.example/artist.png" }`. The image URL must use the configured service host. `DELETE /api/artwork/signature` removes the key and setting. No generated placeholder logo is returned when the service is missing or fails.

## Genre lookup

`GET /api/genre?artist=…` returns `{artist, provider, genres, status}`. Lookup is opt-in through `genreEnabled`; disabled requests return status `disabled` without network traffic. The MusicBrainz adapter requires an exact artist-name match, then reads public genres/tags. It caches successful results for 24 hours and spaces requests to respect the public API’s one-request-per-second guidance. See the [MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API) and [Search API](https://musicbrainz.org/doc/MusicBrainz_API/Search).

## Metadata and music-only playback

`model.Item` preserves `musicVideoType`, an audio counterpart video ID when found, release date/year, and available view/like/comment counts. The parser ignores absent fields. When music-only is enabled and `musicVideoType` identifies an official or user-uploaded music video, playback searches songs for an exact normalized title and artist, then checks album and duration if available. It switches only on a match; otherwise it plays the item the user selected. Other renderer sections remain untouched.

Apple, iTunes, MusicBrainz, and signature keys are stored outside `features.json` with Windows DPAPI, so export/backup does not include them. Local fixture tests exercise exact Community Canvas matching, unsafe URL rejection, 30-minute caching, request cancellation, metered skipping, and static-plus-motion composition, along with provider matching, explicit unsupported states, token headers, artwork placeholder bounds, and MusicBrainz caching. Live-provider and metered-network acceptance remains unverified.

## Signature image display path — 2026-11-11

ART-09 lookup could return a valid signature URL that neither the generic image proxy nor ArtworkImage allowed. GET /api/artwork/signature/image?url= now serves signature images only from the configured HTTPS service origin (host and port), with no URL credentials. Origin is checked before cache access and on every redirect; disconnect removes access even to a cached URL through this route. The generic /api/image host allowlist is unchanged.

The route uses the shared bounded image cache (10 MiB body, 8-second client and 9-second request deadlines). It does not attach the signature lookup Bearer key to image requests. ArtworkImage uses this route for signature results, clears old images when source changes and ignores cancelled blob responses.

Backend TLS fixture proves same-origin image retrieval/cache reuse, denial of unrelated origin and redirect escape, and disconnected-cache denial. UI fixture proves a signature PNG decodes through authenticated local API without direct external image requests. Initial exact-one-request UI assertion was corrected because development StrictMode starts effects twice; backend test separately proves one upstream image fetch across cache hits. Browser artwork/signature regressions 3/3, unit frontend 24/24, frontend production build, go test ./..., go vet ./... and Windows build passed.

Latest EXE build/bin/ytmusic-desktop-artwork.exe SHA256 DDBD03A0D92936A0B8AB25453ED34E7ED5A055CD511BDC8162D47CB6F17207DA. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T121317-535Z-24636.json. Live signature service remains unverified. Goal active; next audit image MIME round-trip and metered behavior/provider capability labels. QA used only isolated data/local fixtures.

## SVG cache MIME and unrecognized cached data — 2026-11-11

Image content type now comes from the same content inspection on network responses and cache hits. Standard raster signatures use http.DetectContentType; an XML root named svg in the SVG namespace is recognized as image/svg+xml. This fixes SVG cache hits previously served as text/xml after reopening the disk cache. No MIME sidecar or cache schema change is required.

Unrecognized or oversized cached content becomes a cache miss and retries the source; an unrecognized upstream body is rejected instead of cached. This is format identification, not full bitmap/SVG structural integrity validation. Host/origin policies, image body cap and timeouts are unchanged.

The Go regression failed before (cached SVG MIME text/xml) and passed after. It verifies one upstream fetch across reopen and a second source fetch after cached bytes are replaced by unrecognized text. Browser PNG and SVG decode tests 2/2 passed. go test ./..., go vet ./... and Windows build passed. Frontend product code unchanged this increment; embedded assets are the previously verified artwork build.

Latest EXE build/bin/ytmusic-desktop-artwork.exe SHA256 93ECEB096594FB51526409BE830C8D0129C7C251D46045DD8FE40E67487D2682. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T121628-751Z-14924.json. No live provider/account or physical-output proof; QA isolated, user profile untouched. Goal active; next metered enforcement and provider capability labels.

## Metered artwork enforcement — 2026-11-11

Metered+disableOnMetered now skips signature lookup with metered-disabled status. Signature image cache hits remain usable; cache misses return 403 without upstream traffic. ArtworkPanel cancels lookup and clears motion/signature output while blocked, then refreshes lookup after preferences save. Active motion is unmounted immediately. Community Canvas is no longer falsely labelled unsupported; Spotify/Tidal remain unsupported.

The Go regression failed before (signature service called despite metered policy) and passed after, including cache hit/miss behavior. Browser artwork/metered/signature 5/5, frontend unit 24/24, frontend build, go test ./..., go vet ./... and Windows build passed. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T122049-286Z-1892.json. EXE SHA256 FAA61B11F9503E16D033DE0165613AA91E3B355B489D2E43A04E76A791AD2348 at build/bin/ytmusic-desktop-artwork.exe. Metered detection remains manual; live services/hardware acceptance not claimed. Goal active. User profiles/credentials untouched.

## Signature configuration key preservation — 2026-11-11

PUT /api/artwork/signature preserves the stored key when apiKey is omitted; an explicitly supplied empty string still clears the credential. Supplied keys reject excessive length/newlines. UI omits blank key input, clears it after save/failure, and refreshes current artwork after signature/Apple configuration changes and signature disconnect. No live credential operation was performed.

Go regression failed before (endpoint edit erased key) and passed after. UI verifies key input clearing, omitted key on resave, refreshed lookup and no playback start. Artwork/metered/signature browser suite 6/6, frontend unit 24/24, production build, go test ./..., go vet ./... and Windows build passed. EXE build/bin/ytmusic-desktop-artwork.exe SHA256 1A9122851ACF9BF0D576C2594EF5A52786FC48A486D4C0E698291402D6C0E41B. Native real-reporting 7/7, zero page errors: artifacts/roadmap-native-2026-11-11T123119-221Z-12840.json. User profile/account untouched; live service validation remains CHECK.

STA-01 promoted DONE after requirement-scoped evidence: actual native playback routes persist local ledger independently of Google/Last.fm on an unauthenticated isolated profile; 2 seconds before pause, unchanged during pause, 4 after resume, one session persisted. Go HTTP transition test covers seek/pause accounting; store tests cover session upsert, monotonic duration, persistence failure and duplicate import rejection. This is component acceptance only, not overall v1 or account/hardware acceptance.

Goal active. Next audit: other CHECK items against their own source/runtime evidence, then close remaining implementation gaps; automatic Windows metered detection and Spotify/Tidal adapters are not claimed implemented.
