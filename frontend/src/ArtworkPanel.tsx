import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";
import { resolveImageSrc } from "./components/Cover";
import { Badge, Button, PasswordInput, Select, Switch, TextInput } from "./ui";
import type { ArtworkResult, Features, Item, MeteredMode } from "./types";

type Lookup = {
  result?: ArtworkResult;
  statuses: Array<{ provider: string; state: string; error?: string }>;
  fallbackThumbnail?: string;
  meteredMode?: MeteredMode;
  autoMetered?: boolean;
  effectiveMetered?: boolean;
};

type ArtworkPrefsResponse = {
  providers?: string[];
  disabled?: Record<string, boolean>;
  disableOnMetered?: boolean;
  metered?: boolean;
  meteredMode?: MeteredMode;
  autoMetered?: boolean;
  effectiveMetered?: boolean;
  appleMusic?: { configured: boolean; storefront: string };
  spotify?: { connected: boolean; lastError?: string };
  signature?: { configured: boolean; baseUrl: string };
  genreEnabled?: boolean;
};

type Props = {
  item?: Item;
  features: Features;
  update: (patch: Partial<Features>) => void;
  onArtwork: (value: ArtworkResult | null) => void;
};

const PROVIDER_LABELS: Record<string, string> = {
  tidal: "tidal (Primary Canvas)",
  apple: "apple (Apple Music)",
  "apple-music": "apple-music",
  itunes: "itunes",
  community: "community",
  spotify: "spotify (Optional Canvas)",
};

export function ArtworkPanel({ item, features, update, onArtwork }: Props) {
  const [artworkRevision, setArtworkRevision] = useState(0);
  const [autoMetered, setAutoMetered] = useState(false);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [configured, setConfigured] = useState<{
    apple: boolean;
    spotify: boolean;
    spotifyError: string;
    signature: boolean;
    signatureUrl: string;
  }>({
    apple: false,
    spotify: false,
    spotifyError: "",
    signature: false,
    signatureUrl: "",
  });
  const [developerToken, setDeveloperToken] = useState("");
  const [spotifySession, setSpotifySession] = useState("");
  const [signatureBaseUrl, setSignatureBaseUrl] = useState("");
  const [signatureKey, setSignatureKey] = useState("");
  const [message, setMessage] = useState("");
  const motionRef = useRef<HTMLVideoElement | null>(null);

  const meteredMode: MeteredMode =
    features.artworkMeteredMode ||
    (features.artworkMetered ? "metered" : "auto");
  const effectiveMetered =
    meteredMode === "metered"
      ? true
      : meteredMode === "unmetered"
        ? false
        : features.artworkMetered || autoMetered;
  const meteredBlocked = effectiveMetered && features.artworkDisableOnMetered;

  useEffect(() => {
    const c = new AbortController();
    api<ArtworkPrefsResponse>("artwork/preferences", undefined, undefined, c.signal)
      .then((v) => {
        if (c.signal.aborted) return;
        setAutoMetered(Boolean(v.autoMetered));
        setConfigured((prev) => ({
          ...prev,
          apple: v.appleMusic?.configured || false,
          spotify: v.spotify?.connected ?? prev.spotify,
          spotifyError: v.spotify?.lastError ?? prev.spotifyError,
          signature: v.signature?.configured || false,
          signatureUrl: v.signature?.baseUrl || "",
        }));
        setSignatureBaseUrl(v.signature?.baseUrl || "");
      })
      .catch(() => {});

    api<{ connected: boolean; lastError?: string }>(
      "artwork/spotify",
      undefined,
      undefined,
      c.signal,
    )
      .then((v) => {
        if (c.signal.aborted) return;
        setConfigured((prev) => ({
          ...prev,
          spotify: Boolean(v.connected),
          spotifyError: v.lastError || "",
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
    if (meteredBlocked) {
      setLookup({
        statuses: [{ provider: "artwork", state: "metered-disabled" }],
        fallbackThumbnail: item.thumbnail,
      });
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
        if (typeof v.autoMetered === "boolean") setAutoMetered(v.autoMetered);
        setLookup(v);
        onArtwork(v.result || null);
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
    meteredBlocked,
    artworkRevision,
  ]);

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
    update(next);
    const mode: MeteredMode =
      next.artworkMeteredMode || (next.artworkMetered ? "metered" : "auto");
    void api<ArtworkPrefsResponse>(
      "artwork/preferences",
      {
        providers: next.artworkProviders,
        disabled: next.artworkDisabled,
        disableOnMetered: next.artworkDisableOnMetered,
        metered: next.artworkMetered,
        meteredMode: mode,
        storefront: next.appleMusicStorefront,
        genreEnabled: next.genreEnabled,
      },
      "PUT",
    )
      .then((res) => {
        if (typeof res?.autoMetered === "boolean") setAutoMetered(res.autoMetered);
        setArtworkRevision((v) => v + 1);
      })
      .catch((e) => setMessage(e instanceof Error ? e.message : "Save failed"));
  }

  async function configureApple() {
    try {
      await api(
        "artwork/apple-music",
        { developerToken, storefront: features.appleMusicStorefront || "us" },
        "PUT",
      );
      setDeveloperToken("");
      setConfigured((v) => ({ ...v, apple: true }));
      setMessage("Apple Music API configured");
      setArtworkRevision((v) => v + 1);
    } catch (e) {
      setDeveloperToken("");
      setMessage(e instanceof Error ? e.message : "Configuration failed");
    }
  }

  async function connectSpotify() {
    try {
      const res = await api<{ connected: boolean; lastError?: string }>(
        "artwork/spotify",
        { spDc: spotifySession.trim() },
        "PUT",
      );
      setSpotifySession("");
      setConfigured((v) => ({
        ...v,
        spotify: Boolean(res?.connected ?? true),
        spotifyError: res?.lastError || "",
      }));
      setMessage("Spotify Canvas connected");
      setArtworkRevision((v) => v + 1);
    } catch (e) {
      setSpotifySession("");
      setMessage(e instanceof Error ? e.message : "Spotify Canvas connection failed");
    }
  }

  async function disconnectSpotify() {
    try {
      await api("artwork/spotify", undefined, "DELETE");
      setSpotifySession("");
      setConfigured((v) => ({ ...v, spotify: false, spotifyError: "" }));
      setMessage("Spotify Canvas disconnected");
      setArtworkRevision((v) => v + 1);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Disconnect failed");
    }
  }

  async function configureSignature() {
    try {
      await api(
        "artwork/signature",
        {
          baseUrl: signatureBaseUrl,
          ...(signatureKey ? { apiKey: signatureKey } : {}),
        },
        "PUT",
      );
      setSignatureKey("");
      setConfigured((v) => ({
        ...v,
        signature: true,
        signatureUrl: signatureBaseUrl,
      }));
      setMessage("Signature service configured");
      setArtworkRevision((v) => v + 1);
    } catch (e) {
      setSignatureKey("");
      setMessage(e instanceof Error ? e.message : "Configuration failed");
    }
  }

  return (
    <div className="artwork-settings ui-stack-md">
      <p className="ui-muted-note">
        {t(features.language, "artistMatch")} {t(features.language, "meteredManual")}
      </p>

      <div className="ui-stack-xs">
        <strong className="ui-subheading">{t(features.language, "providerOrder")}</strong>
        {features.artworkProviders.map((id, index) => (
          <div key={id} className="ui-row-between ui-list-row">
            <span className="ui-text-sm">{PROVIDER_LABELS[id] || id}</span>
            <div className="ui-row-xs">
              <Button
                size="xs"
                disabled={!index}
                onClick={() => {
                  const v = [...features.artworkProviders];
                  [v[index - 1], v[index]] = [v[index], v[index - 1]];
                  saveOrder({ ...features, artworkProviders: v });
                }}
              >
                {t(features.language, "increase")}
              </Button>
              <Button
                size="xs"
                disabled={index === features.artworkProviders.length - 1}
                onClick={() => {
                  const v = [...features.artworkProviders];
                  [v[index + 1], v[index]] = [v[index], v[index + 1]];
                  saveOrder({ ...features, artworkProviders: v });
                }}
              >
                {t(features.language, "decrease")}
              </Button>
              <Switch
                size="sm"
                aria-label={`${id} enabled`}
                checked={!features.artworkDisabled[id]}
                onChange={(checked) =>
                  saveOrder({
                    ...features,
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
        <div className="ui-row-between">
          <strong className="ui-subheading">{t(features.language, "meteredMode")}</strong>
          <Badge tone={autoMetered ? "warning" : "neutral"}>
            {autoMetered
              ? t(features.language, "autoMeteredActive")
              : t(features.language, "autoMeteredInactive")}
          </Badge>
        </div>
        <Select
          aria-label={t(features.language, "meteredMode")}
          value={meteredMode}
          data={[
            { value: "auto", label: t(features.language, "meteredAuto") },
            { value: "metered", label: t(features.language, "meteredForce") },
            { value: "unmetered", label: t(features.language, "meteredUnmetered") },
          ]}
          onChange={(value) => {
            if (!value) return;
            const nextMode = value as MeteredMode;
            saveOrder({
              ...features,
              artworkMeteredMode: nextMode,
              artworkMetered: nextMode === "metered",
            });
          }}
        />
        <Switch
          label={t(features.language, "disableMetered")}
          checked={features.artworkDisableOnMetered}
          onChange={(checked) =>
            saveOrder({ ...features, artworkDisableOnMetered: checked })
          }
          size="sm"
        />
        <Switch
          label={t(features.language, "metered")}
          checked={features.artworkMetered}
          onChange={(checked) =>
            saveOrder({
              ...features,
              artworkMetered: checked,
              artworkMeteredMode: checked ? "metered" : "unmetered",
            })
          }
          size="sm"
        />
        <Switch
          label={t(features.language, "genres")}
          checked={features.genreEnabled}
          onChange={(checked) => saveOrder({ ...features, genreEnabled: checked })}
          size="sm"
        />
      </div>

      <div className="ui-subpanel ui-stack-sm">
        <div className="ui-row-between">
          <strong className="ui-subheading">{t(features.language, "spotifyCanvas")}</strong>
          <Badge tone={configured.spotify ? "success" : "neutral"}>
            {configured.spotify
              ? t(features.language, "connected")
              : t(features.language, "disconnected")}
          </Badge>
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
            disabled={!spotifySession.trim()}
            onClick={() => void connectSpotify()}
          >
            {t(features.language, "spotifyConnect")}
          </Button>
          <Button
            size="xs"
            variant="danger"
            disabled={!configured.spotify}
            onClick={() => void disconnectSpotify()}
          >
            {t(features.language, "spotifyDisconnect")}
          </Button>
        </div>
        {configured.spotifyError && (
          <p className="ui-error-text" role="status">
            {configured.spotifyError}
          </p>
        )}
      </div>

      <div className="ui-subpanel ui-stack-sm">
        <Select
          label={t(features.language, "storefront")}
          value={features.appleMusicStorefront || "us"}
          data={["us", "gb", "id", "jp", "au", "ca", "de", "fr"].map((v) => ({
            value: v,
            label: v.toUpperCase(),
          }))}
          onChange={(v) => v && saveOrder({ ...features, appleMusicStorefront: v })}
        />
        <div className="ui-row-between">
          <span className="ui-text-sm">Apple Music API</span>
          <Badge tone={configured.apple ? "success" : "neutral"}>
            {configured.apple
              ? t(features.language, "connected")
              : t(features.language, "disconnected")}
          </Badge>
        </div>
        <PasswordInput
          label="Apple Music developer token"
          value={developerToken}
          onChange={(e) => setDeveloperToken(e.currentTarget.value)}
          autoComplete="new-password"
        />
        <Button
          size="xs"
          disabled={!developerToken.trim()}
          onClick={() => void configureApple()}
        >
          {t(features.language, "save")}
        </Button>
      </div>

      <div className="ui-subpanel ui-stack-sm">
        <div className="ui-row-between">
          <strong className="ui-subheading">{t(features.language, "signature")}</strong>
          <Badge tone={configured.signature ? "success" : "neutral"}>
            {configured.signature
              ? t(features.language, "connected")
              : t(features.language, "disconnected")}
          </Badge>
        </div>
        <TextInput
          label={t(features.language, "endpoint")}
          value={signatureBaseUrl}
          onChange={(e) => setSignatureBaseUrl(e.currentTarget.value)}
        />
        <PasswordInput
          label={t(features.language, "apiKey")}
          value={signatureKey}
          onChange={(e) => setSignatureKey(e.currentTarget.value)}
          autoComplete="new-password"
        />
        <div className="ui-row-wrap">
          <Button
            size="xs"
            disabled={!signatureBaseUrl.trim()}
            onClick={() => void configureSignature()}
          >
            {t(features.language, "save")}
          </Button>
          <Button
            size="xs"
            variant="light"
            disabled={!configured.signature}
            onClick={() =>
              void api("artwork/signature", undefined, "DELETE")
                .then(() => {
                  setConfigured((v) => ({
                    ...v,
                    signature: false,
                    signatureUrl: "",
                  }));
                  setSignatureKey("");
                  setArtworkRevision((v) => v + 1);
                })
                .catch((e) => setMessage(String(e)))
            }
          >
            {t(features.language, "clear")}
          </Button>
        </div>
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
                alt={t(features.language, "artworkStatus")}
              />
            )}
            <div className="ui-stack-xs">
              <strong>
                {lookup.result?.albumArtworkUrl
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
              alt={t(features.language, "artistPhoto")}
            />
          )}
          {lookup.result?.artistLogoUrl && (
            <ArtworkImage
              className="artwork-artist-logo"
              src={lookup.result.artistLogoUrl}
              alt={t(features.language, "artistLogo")}
            />
          )}
          {!meteredBlocked && lookup.result?.signatureUrl && (
            <ArtworkImage
              className="artwork-artist-logo"
              src={lookup.result.signatureUrl}
              signature
              alt={t(features.language, "signature")}
            />
          )}
          {!meteredBlocked && lookup.result?.motionUrl ? (
            <video
              ref={motionRef}
              className="artwork-motion"
              src={lookup.result.motionUrl}
              controls
              muted
              loop
              playsInline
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
  signature = false,
}: {
  src: string;
  alt: string;
  className: string;
  signature?: boolean;
}) {
  const resolved = resolveImageSrc(src, signature);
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
