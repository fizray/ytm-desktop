import { useEffect, useState } from "react";
import { ExternalLink, Info, LogOut } from "lucide-react";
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
  searchHistory: string[];
  replayEvents: ListeningEvent[];
  replayPeriod: Period;
  onReplayPeriod: (period: Period) => void;
  onLoadReplay: () => void;
  onOpenReplayModal: () => void;
  onUpdateFeatures: (patch: Partial<Features>) => void;
  onUpdateArtwork: (value: ArtworkResult | null) => void;
  onUpdateQuality: (quality: PlayerState["quality"]) => void;
  onToggleAutoplay: (autoplay: boolean) => void;
  onSwitchAccount: () => void;
  onLogout: () => void;
  onPerform: (name: string, action: () => Promise<void>) => Promise<void>;
  onRefreshStatus: () => Promise<void>;
  onSelectSearchHistory: (query: string) => void;
  onClearSearchHistory: () => void;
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
  searchHistory,
  replayEvents,
  replayPeriod,
  onReplayPeriod,
  onLoadReplay,
  onOpenReplayModal,
  onUpdateFeatures,
  onUpdateArtwork,
  onUpdateQuality,
  onToggleAutoplay,
  onSwitchAccount,
  onLogout,
  onPerform,
  onRefreshStatus,
  onSelectSearchHistory,
  onClearSearchHistory,
  onFail,
}: SettingsModalProps) {
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [cacheInfo, setCacheInfo] = useState<{
    audio: { usedBytes: number; maxBytes: number };
    images: { usedBytes: number; maxBytes: number };
  } | null>(null);
  const [cachedItems, setCachedItems] = useState<
    Array<{
      id: string;
      itag: number;
      title: string;
      artist: string;
      bytes: number;
      length: number;
      complete: boolean;
    }>
  >([]);

  useEffect(() => {
    if (!open) return;
    void api<typeof cacheInfo>("cache")
      .then((v) => {
        if (v?.audio) setCacheInfo(v);
      })
      .catch(() => {});
    void api<{ items: typeof cachedItems }>("cache/items")
      .then((v) => setCachedItems(v.items || []))
      .catch(() => setCachedItems([]));
  }, [open]);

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

          <Alert
            tone="warning"
            title={t(features.language, "googleActivity")}
            icon={<Info size={16} />}
          >
            {status?.history.message ??
              t(features.language, "googleActivityUnverified")}
          </Alert>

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
          <div className="ui-subpanel ui-stack-xs">
            <div className="ui-row-between">
              <strong className="ui-subheading">
                {t(features.language, "history")}
              </strong>
              <Button size="xs" variant="subtle" onClick={onClearSearchHistory}>
                {t(features.language, "clearHistory")}
              </Button>
            </div>
            {searchHistory.slice(0, 10).map((q, i) => (
              <button
                type="button"
                key={`${q}-${i}`}
                className="ui-history-row"
                onClick={() => onSelectSearchHistory(q)}
              >
                {q}
              </button>
            ))}
          </div>

          <div className="ui-subpanel ui-stack-sm">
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
                    void api<{ items: typeof cachedItems }>("cache/items").then(
                      (v) => setCachedItems(v.items || []),
                    );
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

            <strong className="ui-subheading">
              {t(features.language, "cachedRenditions")}
            </strong>
            {cachedItems.length ? (
              cachedItems.map((x) => (
                <p className="ui-text-sm" key={`${x.id}-${x.itag}`}>
                  {x.title} · {x.artist} · {(x.bytes / 1048576).toFixed(1)} MiB
                  · {x.complete ? "Complete" : "Partial"}
                </p>
              ))
            ) : (
              <p className="ui-muted-note">
                {t(features.language, "noCacheItems")}
              </p>
            )}
          </div>

          <div className="ui-row-wrap">
            <Button variant="primary" size="sm" onClick={onOpenReplayModal}>
              {t(features.language, "openReplay")}
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={async () => {
                const backup = await api<unknown>("backup");
                const a = document.createElement("a");
                a.href = URL.createObjectURL(
                  new Blob([JSON.stringify(backup, null, 2)], {
                    type: "application/json",
                  }),
                );
                a.download = "ytmd-backup.json";
                a.click();
                URL.revokeObjectURL(a.href);
              }}
            >
              {t(features.language, "backup")}
            </Button>
          </div>

          <TextInput
            type="file"
            accept="application/json"
            label={t(features.language, "importBackup")}
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              if (!file) return;
              if (file.size > 5 * 1024 * 1024) {
                onFail(new Error(t(features.language, "backupTooLarge")));
                return;
              }
              void file
                .text()
                .then((raw) => {
                  const data: unknown = JSON.parse(raw);
                  if (
                    !data ||
                    typeof data !== "object" ||
                    !("version" in data) ||
                    !("state" in data) ||
                    !("listeningHistory" in data)
                  ) {
                    throw new Error(t(features.language, "invalidBackup"));
                  }
                  if (window.confirm(t(features.language, "restoreBackup"))) {
                    return api("backup", data).then(() => location.reload());
                  }
                })
                .catch(onFail);
            }}
          />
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
