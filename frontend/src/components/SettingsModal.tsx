import { useEffect, useState } from "react";
import { ExternalLink, LogOut } from "lucide-react";
import { api } from "../api";
import { t } from "../i18n";
import { ArtworkPanel } from "../ArtworkPanel";
import { IntegrationPanel } from "../IntegrationPanel";
import { ReplayView, aggregateReplay } from "../Replay";
import type { Period } from "../Replay";
import {
  Alert,
  Badge,
  Button,
  Dialog,
  PasswordInput,
  Select,
  Slider,
  Switch,
  Tabs,
  TabsList,
  Tab,
  TabPanel,
  TextInput,
} from "../ui";
import type {
  ArtworkResult,
  Features,
  Item,
  ListeningEvent,
  Page,
  PlayerState,
  Status,
} from "../types";

type LyricsPrefsState = {
  providers: string[];
  disabled: Record<string, boolean>;
  preferWords: boolean;
  offsetSeconds: number;
  blurInactive: boolean;
  romanizeEnabled: boolean;
  translationEnabled: boolean;
};

type LyricsPrefsResponse = LyricsPrefsState & {
  translation?: { configured: boolean; baseUrl: string; target: string };
  romanization?: { configured: boolean; baseUrl: string; language: string };
};

const LYRICS_PROVIDER_NAMES: Record<string, string> = {
  lrclib: "LRCLIB",
  "youtube-music": "YouTube Music",
};

const DEFAULT_LYRICS_PREFS: LyricsPrefsState = {
  providers: ["lrclib", "youtube-music"],
  disabled: {},
  preferWords: true,
  offsetSeconds: 0,
  blurInactive: true,
  romanizeEnabled: false,
  translationEnabled: false,
};

function notifyLyricsPrefsUpdated() {
  window.dispatchEvent(new CustomEvent("ytmd:lyrics-prefs-updated"));
}

export type SettingsModalProps = {
  open: boolean;
  onClose: () => void;
  status: Status | null;
  features: Features;
  state: PlayerState;
  page: Page | null;
  current?: Item;
  nativeMode: boolean;
  busy: string;
  searchHistory?: string[];
  replayEvents: ListeningEvent[];
  replayPeriod: Period;
  onReplayPeriod: (period: Period) => void;
  onLoadReplay: () => void;
  onOpenReplayModal?: () => void;
  onUpdateFeatures: (patch: Partial<Features>) => void;
  onUpdateArtwork: (value: ArtworkResult | null) => void;
  onUpdateQuality: (quality: PlayerState["quality"]) => void;
  onToggleAutoplay: (autoplay: boolean) => void;
  onSwitchAccount: () => void;
  onLogout: () => void;
  onPerform: (name: string, action: () => Promise<void>) => Promise<void>;
  onRefreshStatus: () => Promise<void>;
  onSelectSearchHistory?: (query: string) => void;
  onClearSearchHistory?: () => void;
  onFail: (error: unknown) => void;
};

export default function SettingsModal({
  open,
  onClose,
  status,
  features,
  state,
  page,
  current,
  nativeMode,
  busy,
  replayEvents,
  replayPeriod,
  onReplayPeriod,
  onLoadReplay,
  onUpdateFeatures,
  onUpdateArtwork,
  onUpdateQuality,
  onToggleAutoplay,
  onSwitchAccount,
  onLogout,
  onPerform,
  onRefreshStatus,
  onFail,
}: SettingsModalProps) {
  const en = features.language === "en";
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [cacheInfo, setCacheInfo] = useState<{
    audio: { usedBytes: number; maxBytes: number };
    images: { usedBytes: number; maxBytes: number };
  } | null>(null);

  const [lyricsPrefs, setLyricsPrefs] = useState<LyricsPrefsState>({
    providers: features.lyricsProviders?.length
      ? features.lyricsProviders
      : DEFAULT_LYRICS_PREFS.providers,
    disabled: features.lyricsDisabled || {},
    preferWords: features.lyricsPreferWords ?? true,
    offsetSeconds: features.lyricsOffsetSeconds ?? 0,
    blurInactive: features.lyricsBlurInactive ?? true,
    romanizeEnabled: features.lyricsRomanizeEnabled ?? false,
    translationEnabled: features.lyricsTranslationEnabled ?? false,
  });
  const [lyricsError, setLyricsError] = useState("");
  const [translationConfigured, setTranslationConfigured] = useState(false);
  const [translationUrl, setTranslationUrl] = useState(
    features.lyricsTranslationUrl || "https://libretranslate.com",
  );
  const [translationTarget, setTranslationTarget] = useState(
    features.lyricsTranslationTarget || features.language || "id",
  );
  const [translationKey, setTranslationKey] = useState("");
  const [romanConfigured, setRomanConfigured] = useState(false);
  const [romanUrl, setRomanUrl] = useState(features.lyricsRomanizationUrl || "");
  const [romanLanguage, setRomanLanguage] = useState(
    features.lyricsRomanizationLanguage || "auto",
  );
  const [romanKey, setRomanKey] = useState("");
  const [lyricsSaving, setLyricsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLyricsError("");
    void api<typeof cacheInfo>("cache")
      .then((v) => {
        if (v?.audio) setCacheInfo(v);
      })
      .catch(() => {});
    void api<LyricsPrefsResponse>("lyrics/preferences")
      .then((v) => {
        setLyricsPrefs({
          providers:
            v.providers && v.providers.length
              ? v.providers
              : DEFAULT_LYRICS_PREFS.providers,
          disabled: v.disabled || {},
          preferWords: v.preferWords ?? true,
          offsetSeconds: v.offsetSeconds ?? 0,
          blurInactive: v.blurInactive ?? true,
          romanizeEnabled: v.romanizeEnabled ?? false,
          translationEnabled: v.translationEnabled ?? false,
        });
        setTranslationConfigured(Boolean(v.translation?.configured));
        if (v.translation?.baseUrl) setTranslationUrl(v.translation.baseUrl);
        if (v.translation?.target) setTranslationTarget(v.translation.target);
        setRomanConfigured(Boolean(v.romanization?.configured));
        setRomanUrl(v.romanization?.baseUrl || "");
        setRomanLanguage(v.romanization?.language || "auto");
      })
      .catch(() => {});
  }, [open]);

  async function saveLyricsPrefs(next: LyricsPrefsState) {
    setLyricsPrefs(next);
    setLyricsError("");
    try {
      await api("lyrics/preferences", next, "PUT");
      onUpdateFeatures({
        lyricsProviders: next.providers,
        lyricsDisabled: next.disabled,
        lyricsPreferWords: next.preferWords,
        lyricsOffsetSeconds: next.offsetSeconds,
        lyricsBlurInactive: next.blurInactive,
        lyricsRomanizeEnabled: next.romanizeEnabled,
        lyricsTranslationEnabled: next.translationEnabled,
      });
      notifyLyricsPrefsUpdated();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : en
            ? "Failed to save lyrics preferences"
            : "Preferensi lirik gagal disimpan";
      setLyricsError(msg);
      onFail(err);
    }
  }

  async function saveTranslationConfig(clear = false) {
    setLyricsSaving(true);
    setLyricsError("");
    try {
      if (clear) {
        await api("lyrics/translation", undefined, "DELETE");
        setTranslationConfigured(false);
        setTranslationUrl("https://libretranslate.com");
        setTranslationTarget(features.language || "id");
        onUpdateFeatures({
          lyricsTranslationUrl: "",
          lyricsTranslationTarget: "",
        });
      } else {
        await api(
          "lyrics/translation",
          {
            baseUrl: translationUrl,
            target: translationTarget,
            ...(translationKey ? { apiKey: translationKey } : {}),
          },
          "PUT",
        );
        setTranslationConfigured(true);
        onUpdateFeatures({
          lyricsTranslationUrl: translationUrl,
          lyricsTranslationTarget: translationTarget,
        });
      }
      setTranslationKey("");
      notifyLyricsPrefsUpdated();
    } catch (err) {
      setTranslationKey("");
      setLyricsError(
        err instanceof Error
          ? err.message
          : en
            ? "Translation configuration failed"
            : "Konfigurasi terjemahan gagal",
      );
    } finally {
      setLyricsSaving(false);
    }
  }

  async function saveRomanizationConfig(clear = false) {
    setLyricsSaving(true);
    setLyricsError("");
    try {
      if (clear) {
        await api("lyrics/romanization", undefined, "DELETE");
        setRomanConfigured(false);
        setRomanUrl("");
        onUpdateFeatures({
          lyricsRomanizationUrl: "",
          lyricsRomanizationLanguage: "",
        });
      } else {
        await api(
          "lyrics/romanization",
          {
            baseUrl: romanUrl,
            language: romanLanguage,
            ...(romanKey || !romanConfigured ? { apiKey: romanKey } : {}),
          },
          "PUT",
        );
        setRomanConfigured(true);
        onUpdateFeatures({
          lyricsRomanizationUrl: romanUrl,
          lyricsRomanizationLanguage: romanLanguage,
        });
      }
      setRomanKey("");
      notifyLyricsPrefsUpdated();
    } catch (err) {
      setRomanKey("");
      setLyricsError(
        err instanceof Error
          ? err.message
          : en
            ? "Romanization configuration failed"
            : "Konfigurasi romanisasi gagal",
      );
    } finally {
      setLyricsSaving(false);
    }
  }

  function exportReplayCard() {
    const r = aggregateReplay(replayEvents, replayPeriod);
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 630;
    const c = canvas.getContext("2d");
    if (!c) return;
    c.fillStyle = "#121316";
    c.fillRect(0, 0, 1200, 630);
    c.fillStyle = "#e07a5f";
    c.font = "700 20px sans-serif";
    c.fillText("YTMD REPLAY", 64, 72);
    c.fillStyle = "#f4f5f7";
    c.font = "700 54px sans-serif";
    c.fillText("Your Replay", 64, 134);
    c.font = "500 28px sans-serif";
    c.fillStyle = "#9ca3b0";
    c.fillText(
      `${r.plays} plays · ${(r.seconds / 3600).toFixed(1)} hours · ${r.unique} tracks`,
      64,
      194,
    );
    c.fillStyle = "#f4f5f7";
    c.font = "500 23px sans-serif";
    r.songs
      .slice(0, 8)
      .forEach((x, i) =>
        c.fillText(
          `${i + 1}. ${x.name}${x.artist ? ` · ${x.artist}` : ""} · ${x.plays}`,
          64,
          258 + i * 42,
        ),
      );
    const a = document.createElement("a");
    a.download = "ytmd-replay.png";
    a.href = canvas.toDataURL("image/png");
    a.click();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t(features.language, "settings")}
      size="lg"
    >
      <Tabs defaultValue="account">
        <TabsList className="settings-tabs-list">
          <Tab value="account">{t(features.language, "account")}</Tab>
          <Tab value="playback">{t(features.language, "playback")}</Tab>
          <Tab value="lyrics">{t(features.language, "lyrics")}</Tab>
          <Tab value="artwork">{t(features.language, "artwork")}</Tab>
          <Tab value="scrobble">Last.fm</Tab>
          <Tab value="integrations">{t(features.language, "integrations")}</Tab>
          <Tab value="library-tools">{t(features.language, "library")}</Tab>
          <Tab value="replay" onClick={onLoadReplay}>
            {t(features.language, "replay")}
          </Tab>
        </TabsList>

        <TabPanel value="account" className="ui-stack-md">
          <div className="ui-row-between ui-subpanel">
            <div>
              <strong className="ui-subheading">Google</strong>
              <p className="ui-muted-note">
                {status?.google.connected
                  ? status.google.name
                  : t(features.language, "signedOut")}
              </p>
            </div>
            <Button variant="default" size="sm" onClick={onSwitchAccount}>
              {status?.google.connected
                ? t(features.language, "switchAccount")
                : t(features.language, "signIn")}
            </Button>
          </div>

          {status?.google.connected && (
            <Button
              variant="danger"
              size="sm"
              leftSection={<LogOut size={15} />}
              loading={busy === "logout"}
              onClick={onLogout}
            >
              {t(features.language, "signOutClearQueue")}
            </Button>
          )}

          <p className="ui-muted-note">
            {t(features.language, "accountSeparation")}
          </p>

          <Button
            variant="subtle"
            size="sm"
            onClick={() => void api("quit", {})}
          >
            {t(features.language, "quitApp")}
          </Button>
        </TabPanel>

        <TabPanel value="playback" className="ui-stack-md">
          <Select
            label={t(features.language, "appearanceLanguage")}
            data={[
              { value: "id", label: "Bahasa Indonesia" },
              { value: "en", label: "English" },
            ]}
            value={features.language}
            onChange={(v) => v && onUpdateFeatures({ language: v })}
          />

          <Select
            label={t(features.language, "theme")}
            data={[
              { value: "system", label: t(features.language, "system") },
              { value: "dark", label: t(features.language, "dark") },
              { value: "oled", label: t(features.language, "oled") },
              { value: "light", label: t(features.language, "light") },
            ]}
            value={features.theme}
            onChange={(v) => {
              if (v) onUpdateFeatures({ theme: v as Features["theme"] });
            }}
          />

          <Switch
            label={t(features.language, "coverTint")}
            checked={features.coverTint !== false}
            onChange={(checked) => onUpdateFeatures({ coverTint: checked })}
            size="sm"
          />

          <Switch
            label={t(features.language, "hideVideos")}
            checked={features.hideVideos}
            onChange={(checked) => onUpdateFeatures({ hideVideos: checked })}
            size="sm"
          />

          <Switch
            label={t(features.language, "musicOnly")}
            checked={features.musicOnly}
            onChange={(checked) => onUpdateFeatures({ musicOnly: checked })}
            size="sm"
          />

          {page?.shelves.length ? (
            <div className="ui-subpanel ui-stack-xs">
              <strong className="ui-subheading">
                {t(features.language, "hiddenShelves")}
              </strong>
              {Array.from(new Set(page.shelves.map((s) => s.title))).map(
                (title) => (
                  <Switch
                    key={title}
                    label={title}
                    size="sm"
                    checked={!features.hiddenShelves.includes(title)}
                    onChange={(checked) =>
                      onUpdateFeatures({
                        hiddenShelves: checked
                          ? features.hiddenShelves.filter((v) => v !== title)
                          : [...features.hiddenShelves, title],
                      })
                    }
                  />
                ),
              )}
            </div>
          ) : null}

          <Select
            label={t(features.language, "playbackMode")}
            data={[
              { value: "full", label: t(features.language, "full") },
              { value: "compact", label: t(features.language, "compact") },
            ]}
            value={features.playerMode}
            onChange={(v) => {
              if (v)
                onUpdateFeatures({
                  playerMode: v as Features["playerMode"],
                });
            }}
          />

          <Switch
            label={t(features.language, "reduceMotion")}
            checked={features.reduceMotion}
            onChange={(checked) => onUpdateFeatures({ reduceMotion: checked })}
            size="sm"
          />

          <div className="ui-stack-xs">
            <span className="ui-text-sm">
              Crossfade: {features.crossfadeSeconds} s
            </span>
            <Slider
              min={0}
              max={12}
              step={1}
              value={features.crossfadeSeconds}
              onChange={(v) => onUpdateFeatures({ crossfadeSeconds: v })}
              aria-label="Crossfade"
              disabled={nativeMode}
            />
          </div>

          <Select
            label={t(features.language, "audioQuality")}
            description={t(features.language, "actualQuality")}
            data={[
              {
                value: "highest",
                label: t(features.language, "highestAvailable"),
              },
              {
                value: "balanced",
                label: t(features.language, "balancedQuality"),
              },
            ]}
            value={state.quality}
            onChange={(value) => {
              if (value === "highest" || value === "balanced") {
                onUpdateQuality(value);
              }
            }}
          />

          <Switch
            label={t(features.language, "autoplay")}
            description={t(features.language, "autoplayDescription")}
            checked={state.autoplay}
            onChange={onToggleAutoplay}
            size="sm"
          />

          <div className="ui-subpanel ui-stack-sm">
            <strong className="ui-subheading">
              {t(features.language, "cache")}
            </strong>
            <span className="ui-text-sm">
              {t(features.language, "cacheAudio")}:{" "}
              {Math.round(features.audioCacheBytes / 1048576)}
            </span>
            <Slider
              min={64}
              max={4096}
              step={64}
              value={Math.round(features.audioCacheBytes / 1048576)}
              onChangeEnd={(v) =>
                onUpdateFeatures({ audioCacheBytes: v * 1048576 })
              }
              aria-label={t(features.language, "cacheAudio")}
            />
            <span className="ui-text-sm">
              {t(features.language, "cacheImages")}:{" "}
              {Math.round(features.imageCacheBytes / 1048576)}
            </span>
            <Slider
              min={16}
              max={1024}
              step={16}
              value={Math.round(features.imageCacheBytes / 1048576)}
              onChangeEnd={(v) =>
                onUpdateFeatures({ imageCacheBytes: v * 1048576 })
              }
              aria-label={t(features.language, "cacheImages")}
            />
          </div>

          <p className="ui-muted-note">
            {t(features.language, "windowsOutputNote")}
          </p>

          {status?.nativeMedia?.error && (
            <Alert
              tone="warning"
              title={t(features.language, "mediaUnavailable")}
            >
              {status.nativeMedia.error}
            </Alert>
          )}
        </TabPanel>

        <TabPanel value="lyrics" className="ui-stack-md">
          {lyricsError && <Alert tone="warning">{lyricsError}</Alert>}

          <div className="ui-subpanel ui-stack-sm">
            <strong className="ui-subheading">
              {t(features.language, "lyrics")}
            </strong>
            <Switch
              label={t(features.language, "blurInactiveLyrics")}
              checked={lyricsPrefs.blurInactive}
              onChange={(checked) =>
                void saveLyricsPrefs({ ...lyricsPrefs, blurInactive: checked })
              }
              size="sm"
            />
            <Switch
              label={t(features.language, "preferWordTiming")}
              checked={lyricsPrefs.preferWords}
              onChange={(checked) =>
                void saveLyricsPrefs({ ...lyricsPrefs, preferWords: checked })
              }
              size="sm"
            />
            <div className="ui-stack-xs">
              <span className="ui-text-sm">
                {t(features.language, "offset")}:{" "}
                {lyricsPrefs.offsetSeconds > 0
                  ? `+${lyricsPrefs.offsetSeconds}`
                  : lyricsPrefs.offsetSeconds}{" "}
                s
              </span>
              <Slider
                min={-30}
                max={30}
                step={1}
                value={lyricsPrefs.offsetSeconds}
                onChange={(offsetSeconds) =>
                  setLyricsPrefs((prev) => ({ ...prev, offsetSeconds }))
                }
                onChangeEnd={(offsetSeconds) =>
                  void saveLyricsPrefs({ ...lyricsPrefs, offsetSeconds })
                }
                aria-label={t(features.language, "offset")}
              />
            </div>
          </div>

          <div className="ui-subpanel ui-stack-sm">
            <strong className="ui-subheading">
              {t(features.language, "providerLyrics")}
            </strong>
            <Select
              label={t(features.language, "chooseProvider")}
              data={lyricsPrefs.providers.map((id) => ({
                value: id,
                label: LYRICS_PROVIDER_NAMES[id] || id,
              }))}
              value={lyricsPrefs.providers[0] || "lrclib"}
              onChange={(selected) => {
                if (!selected) return;
                const reordered = [
                  selected,
                  ...lyricsPrefs.providers.filter((id) => id !== selected),
                ];
                void saveLyricsPrefs({
                  ...lyricsPrefs,
                  providers: reordered,
                  disabled: { ...lyricsPrefs.disabled, [selected]: false },
                });
              }}
            />
            {lyricsPrefs.providers.map((id, i) => (
              <div key={id} className="ui-row-between">
                <span className="ui-text-sm">
                  {LYRICS_PROVIDER_NAMES[id] || id}
                </span>
                <div className="ui-row-xs">
                  <Button
                    size="xs"
                    disabled={i === 0}
                    onClick={() => {
                      const providers = [...lyricsPrefs.providers];
                      [providers[i - 1], providers[i]] = [
                        providers[i],
                        providers[i - 1],
                      ];
                      void saveLyricsPrefs({ ...lyricsPrefs, providers });
                    }}
                  >
                    {t(features.language, "increase")}
                  </Button>
                  <Button
                    size="xs"
                    disabled={i === lyricsPrefs.providers.length - 1}
                    onClick={() => {
                      const providers = [...lyricsPrefs.providers];
                      [providers[i + 1], providers[i]] = [
                        providers[i],
                        providers[i + 1],
                      ];
                      void saveLyricsPrefs({ ...lyricsPrefs, providers });
                    }}
                  >
                    {t(features.language, "decrease")}
                  </Button>
                  <Switch
                    size="sm"
                    aria-label={`${LYRICS_PROVIDER_NAMES[id] || id} enabled`}
                    checked={!lyricsPrefs.disabled[id]}
                    onChange={(enabled) =>
                      void saveLyricsPrefs({
                        ...lyricsPrefs,
                        disabled: { ...lyricsPrefs.disabled, [id]: !enabled },
                      })
                    }
                  />
                </div>
              </div>
            ))}
            <p className="ui-muted-note">
              {t(features.language, "providerOrderHint")}
            </p>
          </div>

          <div className="ui-subpanel ui-stack-sm">
            <div className="ui-row-between">
              <strong className="ui-subheading">
                {en ? "Romanize" : "Romanisasi"}
              </strong>
              <Badge tone={romanConfigured ? "success" : "neutral"}>
                {romanConfigured
                  ? t(features.language, "connected")
                  : t(features.language, "notConfigured")}
              </Badge>
            </div>
            <Switch
              label={t(features.language, "romanize")}
              checked={lyricsPrefs.romanizeEnabled}
              onChange={(checked) =>
                void saveLyricsPrefs({
                  ...lyricsPrefs,
                  romanizeEnabled: checked,
                })
              }
              size="sm"
            />
            <p className="ui-muted-note">{t(features.language, "kanaNote")}</p>
            <TextInput
              label={en ? "Romanization service URL (optional)" : "URL layanan romanisasi (opsional)"}
              value={romanUrl}
              onChange={(e) => setRomanUrl(e.currentTarget.value)}
            />
            <TextInput
              label={en ? "Source language code" : "Kode bahasa sumber"}
              value={romanLanguage}
              onChange={(e) => setRomanLanguage(e.currentTarget.value)}
            />
            <PasswordInput
              label={en ? "Romanization API key" : "API key romanisasi"}
              value={romanKey}
              onChange={(e) => setRomanKey(e.currentTarget.value)}
              autoComplete="new-password"
            />
            <div className="ui-row-wrap">
              <Button
                size="xs"
                variant="primary"
                loading={lyricsSaving}
                disabled={!romanUrl || !romanLanguage}
                onClick={() => void saveRomanizationConfig(false)}
              >
                {en ? "Save romanization" : "Simpan romanisasi"}
              </Button>
              <Button
                size="xs"
                variant="subtle"
                disabled={!romanConfigured || lyricsSaving}
                onClick={() => void saveRomanizationConfig(true)}
              >
                {t(features.language, "clear")}
              </Button>
            </div>
          </div>

          <div className="ui-subpanel ui-stack-sm">
            <div className="ui-row-between">
              <strong className="ui-subheading">
                {t(features.language, "translationSettings")}
              </strong>
              <Badge tone={translationConfigured ? "success" : "neutral"}>
                {translationConfigured
                  ? t(features.language, "connected")
                  : t(features.language, "notConfigured")}
              </Badge>
            </div>
            <Switch
              label={t(features.language, "showTranslation")}
              checked={lyricsPrefs.translationEnabled}
              onChange={(checked) =>
                void saveLyricsPrefs({
                  ...lyricsPrefs,
                  translationEnabled: checked,
                })
              }
              size="sm"
            />
            <TextInput
              label={t(features.language, "translationEndpoint")}
              value={translationUrl}
              onChange={(e) => setTranslationUrl(e.currentTarget.value)}
            />
            <Switch
              label={t(features.language, "translationFollowUI")}
              checked={translationTarget === "ui"}
              onChange={(checked) =>
                setTranslationTarget(checked ? "ui" : features.language || "id")
              }
              size="sm"
            />
            <TextInput
              label={t(features.language, "targetLanguage")}
              value={
                translationTarget === "ui"
                  ? features.language
                  : translationTarget
              }
              disabled={translationTarget === "ui"}
              onChange={(e) => setTranslationTarget(e.currentTarget.value)}
            />
            <PasswordInput
              label={t(features.language, "apiKey")}
              value={translationKey}
              onChange={(e) => setTranslationKey(e.currentTarget.value)}
              autoComplete="new-password"
            />
            <div className="ui-row-wrap">
              <Button
                size="xs"
                variant="primary"
                loading={lyricsSaving}
                disabled={!translationUrl || !translationTarget}
                onClick={() => void saveTranslationConfig(false)}
              >
                {t(features.language, "saveEndpoint")}
              </Button>
              <Button
                size="xs"
                variant="subtle"
                disabled={!translationConfigured || lyricsSaving}
                onClick={() => void saveTranslationConfig(true)}
              >
                {t(features.language, "clear")}
              </Button>
            </div>
            <p className="ui-muted-note">
              {t(features.language, "translateSource")}
            </p>
          </div>
        </TabPanel>

        <TabPanel value="artwork">
          <ArtworkPanel
            item={current}
            features={features}
            update={onUpdateFeatures}
            onArtwork={onUpdateArtwork}
          />
        </TabPanel>

        <TabPanel value="scrobble" className="ui-stack-md">
          <div className="ui-row-between ui-subpanel">
            <div>
              <strong className="ui-subheading">Last.fm</strong>
              <p className="ui-muted-note">
                {status?.lastfm.connected
                  ? `${t(features.language, "connectedAs")} ${status.lastfm.user}`
                  : t(features.language, "lastfmConnectNote")}
              </p>
            </div>
            <Badge tone={status?.lastfm.connected ? "success" : "neutral"}>
              {status?.lastfm.connected
                ? t(features.language, "connected")
                : t(features.language, "signedOut")}
            </Badge>
          </div>

          {status?.lastfm.connected ? (
            <Switch
              label={t(features.language, "pauseSubmissions")}
              description={t(features.language, "scrobblePauseDescription")}
              checked={status.lastfm.paused}
              onChange={(paused) =>
                void onPerform("lastfm-pause", async () => {
                  await api("lastfm/pause", { paused });
                  await onRefreshStatus();
                })
              }
            />
          ) : (
            <div className="ui-stack-sm">
              {!status?.lastfm.configured && (
                <>
                  <p className="ui-muted-note">
                    {t(features.language, "lastfmCredentialsNote")}
                  </p>
                  <TextInput
                    label={t(features.language, "lastfmApiKey")}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.currentTarget.value)}
                    autoComplete="off"
                  />
                  <PasswordInput
                    label={t(features.language, "sharedSecret")}
                    value={apiSecret}
                    onChange={(e) => setApiSecret(e.currentTarget.value)}
                    autoComplete="new-password"
                  />
                  <Button
                    variant="default"
                    disabled={!apiKey || !apiSecret}
                    loading={busy === "lastfm-config"}
                    onClick={() =>
                      void onPerform("lastfm-config", async () => {
                        await api("lastfm/configure", {
                          key: apiKey,
                          secret: apiSecret,
                        });
                        setApiKey("");
                        setApiSecret("");
                        await onRefreshStatus();
                      })
                    }
                  >
                    {t(features.language, "saveCredentials")}
                  </Button>
                </>
              )}
              <Button
                variant="primary"
                disabled={!status?.lastfm.configured}
                leftSection={<ExternalLink size={15} />}
                loading={busy === "lastfm-start"}
                onClick={() =>
                  void onPerform("lastfm-start", async () => {
                    await api("lastfm/start", {});
                  })
                }
              >
                {t(features.language, "connectLastfm")}
              </Button>
              <Button
                variant="default"
                disabled={!status?.lastfm.configured}
                loading={busy === "lastfm-complete"}
                onClick={() =>
                  void onPerform("lastfm-complete", async () => {
                    await api("lastfm/complete", {});
                    await onRefreshStatus();
                  })
                }
              >
                {t(features.language, "permissionGranted")}
              </Button>
            </div>
          )}

          {(status?.lastfm.connected || (status?.lastfm.pending || 0) > 0) && (
            <div className="ui-stack-sm">
              <p className="ui-muted-note">
                {status?.lastfm.pending}{" "}
                {t(features.language, "scrobblesPending")}
              </p>
              {!!status?.lastfm.held && (
                <Alert
                  tone="warning"
                  title={`${status.lastfm.held} ${t(features.language, "heldSubmissions")}`}
                >
                  {t(features.language, "lastfmHeldNote")}
                </Alert>
              )}
              <Button
                variant="danger"
                size="sm"
                loading={busy === "lastfm-disconnect"}
                onClick={() =>
                  void onPerform("lastfm-disconnect", async () => {
                    try {
                      await api("lastfm/disconnect", {});
                    } finally {
                      await onRefreshStatus();
                    }
                  })
                }
              >
                {t(features.language, "lastfmDisconnect")}
              </Button>
            </div>
          )}

          {status?.lastfm.error && (
            <Alert tone="warning">{status.lastfm.error}</Alert>
          )}
          <p className="ui-muted-note">{t(features.language, "scrobbleNote")}</p>
        </TabPanel>

        <TabPanel value="integrations">
          <IntegrationPanel
            features={features}
            update={onUpdateFeatures}
            language={features.language}
          />
        </TabPanel>

        <TabPanel value="library-tools" className="ui-stack-md">
          <div className="ui-subpanel ui-stack-sm">
            <strong className="ui-subheading">
              {t(features.language, "cache")}
            </strong>
            <p className="ui-text-sm">
              {t(features.language, "cacheAudio")}:{" "}
              {cacheInfo
                ? `${(cacheInfo.audio.usedBytes / 1048576).toFixed(1)} / ${(cacheInfo.audio.maxBytes / 1048576).toFixed(0)} MiB`
                : t(features.language, "unavailable")}{" "}
              · {t(features.language, "cacheImages")}:{" "}
              {cacheInfo
                ? `${(cacheInfo.images.usedBytes / 1048576).toFixed(1)} / ${(cacheInfo.images.maxBytes / 1048576).toFixed(0)} MiB`
                : t(features.language, "unavailable")}
            </p>
            <div className="ui-row-wrap">
              <Button
                variant="danger"
                size="xs"
                disabled={!cacheInfo?.audio.usedBytes}
                onClick={() =>
                  void onPerform("clear-audio-cache", async () => {
                    await api("cache?namespace=audio", undefined, "DELETE");
                    setCacheInfo({
                      ...cacheInfo!,
                      audio: { ...cacheInfo!.audio, usedBytes: 0 },
                    });
                  })
                }
              >
                {t(features.language, "clearAudio")}
              </Button>
              <Button
                variant="danger"
                size="xs"
                disabled={!cacheInfo?.images.usedBytes}
                onClick={() =>
                  void onPerform("clear-image-cache", async () => {
                    await api("cache?namespace=images", undefined, "DELETE");
                    setCacheInfo({
                      ...cacheInfo!,
                      images: { ...cacheInfo!.images, usedBytes: 0 },
                    });
                  })
                }
              >
                {t(features.language, "clearImages")}
              </Button>
            </div>
          </div>
        </TabPanel>

        <TabPanel value="replay">
          <ReplayView
            events={replayEvents}
            period={replayPeriod}
            onPeriod={onReplayPeriod}
            genreEnabled={features.genreEnabled}
            language={features.language}
            exportCard={exportReplayCard}
          />
        </TabPanel>
      </Tabs>
    </Dialog>
  );
}
