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
