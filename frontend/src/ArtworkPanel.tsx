import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";
import { resolveImageSrc } from "./components/Cover";
import { Badge, Button, PasswordInput, Select, Switch } from "./ui";
import type { ArtworkResult, Features, Item } from "./types";

type Lookup = {
  result?: ArtworkResult;
  statuses: Array<{ provider: string; state: string; error?: string }>;
  fallbackThumbnail?: string;
};

type SpotifyStatusResponse = {
  connected: boolean;
  expired?: boolean;
  lastError?: string;
};

type ArtworkPrefsResponse = {
  providers?: string[];
  disabled?: Record<string, boolean>;
  appleMusic?: { storefront: string };
  spotify?: SpotifyStatusResponse;
  genreEnabled?: boolean;
};

type Props = {
  item?: Item;
  features: Features;
  update: (patch: Partial<Features>) => void;
  onArtwork: (value: ArtworkResult | null) => void;
};

const VALID_PROVIDERS = new Set(["apple", "tidal", "spotify"]);
const DEFAULT_PROVIDERS = ["apple", "tidal", "spotify"];

const PROVIDER_LABELS: Record<string, string> = {
  apple: "Apple Music (Animated Artwork)",
  tidal: "Tidal (Video Covers)",
  spotify: "Spotify Canvas (Optional)",
};

function sanitizeProviderList(raw?: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of raw || []) {
    const normalized = id === "apple-music" ? "apple" : id;
    if (VALID_PROVIDERS.has(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out.length ? out : DEFAULT_PROVIDERS;
}

export function ArtworkPanel({ item, features, update, onArtwork }: Props) {
  const [artworkRevision, setArtworkRevision] = useState(0);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [spotifyState, setSpotifyState] = useState<{
    connected: boolean;
    expired: boolean;
    lastError: string;
    busy: boolean;
  }>({
    connected: false,
    expired: false,
    lastError: "",
    busy: false,
  });
  const [spotifySession, setSpotifySession] = useState("");
  const [message, setMessage] = useState("");
  const [motionSrc, setMotionSrc] = useState("");
  const motionRef = useRef<HTMLVideoElement | null>(null);

  const activeProviders = sanitizeProviderList(features.artworkProviders);

  useEffect(() => {
    const c = new AbortController();
    api<ArtworkPrefsResponse>("artwork/preferences", undefined, undefined, c.signal)
      .then((v) => {
        if (c.signal.aborted) return;
        if (v.spotify) {
          setSpotifyState((prev) => ({
            ...prev,
            connected: Boolean(v.spotify?.connected),
            expired: Boolean(v.spotify?.expired),
            lastError: v.spotify?.lastError || "",
          }));
        }
      })
      .catch(() => {});

    api<SpotifyStatusResponse>("artwork/spotify", undefined, undefined, c.signal)
      .then((v) => {
        if (c.signal.aborted) return;
        setSpotifyState((prev) => ({
          ...prev,
          connected: Boolean(v.connected),
          expired: Boolean(v.expired),
          lastError: v.lastError || "",
        }));
      })
      .catch(() => {});

    return () => c.abort();
  }, []);

  useEffect(() => {
    if (!item) {
      setLookup(null);
      onArtwork(null);
      return;
    }
    const c = new AbortController();
    setLookup(null);
    onArtwork(null);
    const q = new URLSearchParams({
      id: item.id,
      title: item.title,
      artist: item.artist,
      album: item.album || "",
      duration: String(item.duration || 0),
      kind: item.kind,
      thumbnail: item.thumbnail || "",
    });
    api<Lookup>(`artwork?${q}`, undefined, undefined, c.signal)
      .then((v) => {
        if (c.signal.aborted) return;
        setLookup(v);
        onArtwork(v.result || null);
        if (v.statuses?.some((s) => s.provider === "spotify" && s.state === "failed")) {
          void api<SpotifyStatusResponse>("artwork/spotify", undefined, undefined, c.signal)
            .then((st) => {
              if (c.signal.aborted) return;
              setSpotifyState((prev) => ({
                ...prev,
                connected: Boolean(st.connected),
                expired: Boolean(st.expired),
                lastError: st.lastError || "",
              }));
            })
            .catch(() => {});
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) {
          setMessage(
            e instanceof Error ? e.message : t(features.language, "statusError"),
          );
        }
      });
    return () => c.abort();
  }, [
    item?.id,
    item?.title,
    item?.artist,
    item?.album,
    item?.duration,
    item?.thumbnail,
    item?.kind,
    artworkRevision,
  ]);

  useEffect(() => {
    setMotionSrc(lookup?.result?.motionUrl || "");
  }, [lookup?.result?.motionUrl]);

  // Pause motion canvas preview when document is hidden
  useEffect(() => {
    const onVisibility = () => {
      const video = motionRef.current;
      if (!video) return;
      if (document.hidden) video.pause();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  function saveOrder(next: Features) {
    const providers = sanitizeProviderList(next.artworkProviders);
    const cleanedDisabled: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(next.artworkDisabled || {})) {
      const normalized = k === "apple-music" ? "apple" : k;
      if (VALID_PROVIDERS.has(normalized) && v) {
        cleanedDisabled[normalized] = true;
      }
    }
    const normalizedFeatures: Features = {
      ...next,
      artworkProviders: providers,
      artworkDisabled: cleanedDisabled,
    };
    update(normalizedFeatures);
    void api<ArtworkPrefsResponse>(
      "artwork/preferences",
      {
        providers,
        disabled: cleanedDisabled,
        storefront: normalizedFeatures.appleMusicStorefront || "us",
        genreEnabled: normalizedFeatures.genreEnabled,
      },
      "PUT",
    )
      .then(() => {
        setArtworkRevision((v) => v + 1);
      })
      .catch((e) => setMessage(e instanceof Error ? e.message : "Save failed"));
  }

  async function connectSpotify() {
    const value = spotifySession.trim();
    if (!value) return;
    setSpotifyState((prev) => ({ ...prev, busy: true, lastError: "" }));
    setMessage("");
    try {
      const res = await api<SpotifyStatusResponse>(
        "artwork/spotify",
        { spDc: value },
        "PUT",
      );
      setSpotifySession("");
      setSpotifyState({
        connected: Boolean(res?.connected),
        expired: Boolean(res?.expired),
        lastError: res?.lastError || "",
        busy: false,
      });
      // Automatically enable Spotify in the provider list when connected.
      if (features.artworkDisabled?.spotify) {
        const nextDisabled = { ...features.artworkDisabled };
        delete nextDisabled.spotify;
        update({ ...features, artworkProviders: activeProviders, artworkDisabled: nextDisabled });
      }
      setMessage("Spotify Canvas connected");
      setArtworkRevision((v) => v + 1);
    } catch (e) {
      setSpotifySession("");
      const errText =
        e instanceof Error ? e.message : "Spotify Canvas connection failed";
      setSpotifyState({
        connected: false,
        expired: /expired|invalid|unauthorized/i.test(errText),
        lastError: errText,
        busy: false,
      });
    }
  }

  async function disconnectSpotify() {
    setSpotifyState((prev) => ({ ...prev, busy: true }));
    try {
      await api("artwork/spotify", undefined, "DELETE");
      setSpotifySession("");
      setSpotifyState({
        connected: false,
        expired: false,
        lastError: "",
        busy: false,
      });
      setMessage("Spotify Canvas disconnected");
      setArtworkRevision((v) => v + 1);
    } catch (e) {
      setSpotifyState((prev) => ({ ...prev, busy: false }));
      setMessage(e instanceof Error ? e.message : "Disconnect failed");
    }
  }

  const spotifyBadgeTone = spotifyState.connected
    ? "success"
    : spotifyState.expired
      ? "warning"
      : "neutral";
  const spotifyBadgeLabel = spotifyState.connected
    ? t(features.language, "connected")
    : spotifyState.expired
      ? features.language === "en"
        ? "Session expired"
        : "Sesi kedaluwarsa"
      : t(features.language, "disconnected");

  return (
    <div className="artwork-settings ui-stack-md">
      <p className="ui-muted-note">{t(features.language, "artistMatch")}</p>

      <div className="ui-stack-xs">
        <strong className="ui-subheading">{t(features.language, "providerOrder")}</strong>
        {activeProviders.map((id, index) => (
          <div key={id} className="ui-row-between ui-list-row">
            <span className="ui-text-sm">{PROVIDER_LABELS[id] || id}</span>
            <div className="ui-row-xs">
              <Button
                size="xs"
                disabled={!index}
                onClick={() => {
                  const v = [...activeProviders];
                  [v[index - 1], v[index]] = [v[index], v[index - 1]];
                  saveOrder({ ...features, artworkProviders: v });
                }}
              >
                {t(features.language, "increase")}
              </Button>
              <Button
                size="xs"
                disabled={index === activeProviders.length - 1}
                onClick={() => {
                  const v = [...activeProviders];
                  [v[index + 1], v[index]] = [v[index], v[index + 1]];
                  saveOrder({ ...features, artworkProviders: v });
                }}
              >
                {t(features.language, "decrease")}
              </Button>
              <Switch
                size="sm"
                aria-label={`${id} enabled`}
                checked={!features.artworkDisabled?.[id]}
                onChange={(checked) =>
                  saveOrder({
                    ...features,
                    artworkProviders: activeProviders,
                    artworkDisabled: {
                      ...features.artworkDisabled,
                      [id]: !checked,
                    },
                  })
                }
              />
            </div>
          </div>
        ))}
      </div>

      <div className="ui-subpanel ui-stack-sm">
        <Select
          label={t(features.language, "storefront")}
          value={features.appleMusicStorefront || "us"}
          data={["us", "gb", "id", "jp", "au", "ca", "de", "fr"].map((v) => ({
            value: v,
            label: v.toUpperCase(),
          }))}
          onChange={(v) =>
            v &&
            saveOrder({
              ...features,
              artworkProviders: activeProviders,
              appleMusicStorefront: v,
            })
          }
        />
        <p className="ui-muted-note">
          {features.language === "en"
            ? "Apple Music animated artwork and artist headers work automatically using Apple's public web catalog — no developer token or account required."
            : "Artwork animasi dan header artis Apple Music bekerja otomatis melalui katalog publik Apple — tanpa token developer atau akun."}
        </p>
        <Switch
          label={t(features.language, "genres")}
          checked={features.genreEnabled}
          onChange={(checked) =>
            saveOrder({
              ...features,
              artworkProviders: activeProviders,
              genreEnabled: checked,
            })
          }
          size="sm"
        />
      </div>

      <div className="ui-subpanel ui-stack-sm">
        <div className="ui-row-between">
          <strong className="ui-subheading">{t(features.language, "spotifyCanvas")}</strong>
          <Badge tone={spotifyBadgeTone}>{spotifyBadgeLabel}</Badge>
        </div>
        <p className="ui-muted-note">{t(features.language, "spotifyCanvasNote")}</p>
        <PasswordInput
          label={t(features.language, "spotifySessionInput")}
          value={spotifySession}
          onChange={(e) => setSpotifySession(e.currentTarget.value)}
          autoComplete="new-password"
        />
        <div className="ui-row-wrap">
          <Button
            size="xs"
            variant="primary"
            disabled={!spotifySession.trim() || spotifyState.busy}
            onClick={() => void connectSpotify()}
          >
            {t(features.language, "spotifyConnect")}
          </Button>
          <Button
            size="xs"
            variant="danger"
            disabled={(!spotifyState.connected && !spotifyState.expired) || spotifyState.busy}
            onClick={() => void disconnectSpotify()}
          >
            {t(features.language, "spotifyDisconnect")}
          </Button>
        </div>
        {spotifyState.lastError && (
          <p className="ui-error-text" role="status">
            {spotifyState.lastError}
          </p>
        )}
      </div>

      {message && (
        <p role="status" className="ui-status-note">
          {message}
        </p>
      )}

      <hr className="artwork-divider" />

      {!item ? (
        <p className="ui-muted-note">{t(features.language, "noArtwork")}</p>
      ) : !lookup ? (
        <p className="ui-muted-note">{t(features.language, "loading")}</p>
      ) : (
        <div className="ui-stack-sm">
          <div className="artwork-preview-row">
            {(lookup.result?.albumArtworkUrl || lookup.fallbackThumbnail) && (
              <ArtworkImage
                className="artwork-preview"
                src={
                  lookup.result?.albumArtworkUrl || lookup.fallbackThumbnail || ""
                }
                size={240}
                alt={t(features.language, "artworkStatus")}
              />
            )}
            <div className="ui-stack-xs">
              <strong>
                {lookup.result?.motionUrl || lookup.result?.albumArtworkUrl
                  ? t(features.language, "matchedArtwork")
                  : t(features.language, "fallback")}
              </strong>
              <span className="ui-text-sm">
                {item.title} · {item.artist}
              </span>
              <span className="ui-muted-note">
                {lookup.result?.year || item.year || ""}{" "}
                {lookup.result?.releaseDate || item.releaseDate || ""}
              </span>
              {lookup.result?.genres?.length ? (
                <span className="ui-text-sm">
                  {lookup.result.genres.join(" · ")}
                </span>
              ) : null}
            </div>
          </div>

          {lookup.result?.artistArtworkUrl && (
            <ArtworkImage
              className="artwork-artist-image"
              src={lookup.result.artistArtworkUrl}
              size={600}
              alt={t(features.language, "artistPhoto")}
            />
          )}
          {lookup.result?.artistLogoUrl && (
            <ArtworkImage
              className="artwork-artist-logo"
              src={lookup.result.artistLogoUrl}
              size={400}
              alt={t(features.language, "artistLogo")}
            />
          )}
          {motionSrc ? (
            <video
              ref={motionRef}
              className="artwork-motion"
              src={motionSrc}
              controls
              muted
              loop
              playsInline
              onError={() => {
                const fallback = lookup.result?.motionFallbackUrl;
                if (fallback && motionSrc !== fallback) {
                  setMotionSrc(fallback);
                }
              }}
            />
          ) : (
            <p className="ui-muted-note">
              {t(features.language, "motionUnavailable")}
            </p>
          )}
          <div className="ui-stack-xs">
            {lookup.statuses.map((v) => (
              <span className="ui-muted-note" key={v.provider}>
                {v.provider}: {v.state}
                {v.error ? ` · ${v.error}` : ""}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function ArtworkImage({
  src,
  alt,
  className,
  size,
}: {
  src: string;
  alt: string;
  className: string;
  size?: number;
}) {
  const resolved = resolveImageSrc(src, size);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  if (!resolved || failed) return null;
  return (
    <img
      className={className}
      src={resolved}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="same-origin"
      onError={() => setFailed(true)}
    />
  );
}
