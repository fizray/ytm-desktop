import React, { useEffect, useRef, useState } from "react";
import { AudioLines, GripVertical, ListMusic, Play } from "lucide-react";
import { Cover } from "./Cover";
import { MotionArtwork } from "./MotionArtwork";
import { AudioTelemetry } from "./AudioTelemetry";
import { LyricsPanel } from "../LyricsPanel";
import { Switch, Tabs, TabsList, Tab, TabPanel } from "../ui";
import { time } from "../queue";
import { t } from "../i18n";
import type { ArtworkResult, Item, NativeAudioStatus, StreamInfo } from "../types";

export type FullPlayerTab = "next" | "lyrics" | "telemetry";

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

function validHex(value: unknown): string | undefined {
  return typeof value === "string" && HEX_COLOR_RE.test(value.trim())
    ? value.trim()
    : undefined;
}

function parseHexRGB(hex: string): [number, number, number] {
  const raw = hex.slice(1);
  const full =
    raw.length === 3
      ? `${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`
      : raw;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function isChromaticAmbientColor(hex: string): boolean {
  const [r, g, b] = parseHexRGB(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return chroma >= 36 && max >= 44 && luma <= 195;
}

function colorLuma(hex: string): number {
  const [r, g, b] = parseHexRGB(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function resolveArtworkColorStyle(
  artwork: ArtworkResult | null,
): React.CSSProperties | undefined {
  const colors = artwork?.colors;
  if (!colors || typeof colors !== "object") return undefined;

  const bg =
    validHex(colors.background) ??
    validHex(colors.key) ??
    validHex(colors.primary);

  const glowCandidates = [
    validHex(colors.key),
    validHex(colors.primary),
    validHex(colors.secondary),
    validHex(colors.background),
  ].filter((c): c is string => Boolean(c));

  const glow =
    glowCandidates.find((c) => isChromaticAmbientColor(c)) ??
    [...glowCandidates].sort((a, b) => colorLuma(a) - colorLuma(b))[0] ??
    bg;

  if (!bg && !glow) return undefined;
  const style: Record<string, string> = {};
  if (bg) style["--art-bg"] = bg;
  if (glow) style["--art-glow"] = glow;
  return style as React.CSSProperties;
}

export type FullPlayerViewProps = {
  item?: Item;
  artwork: ArtworkResult | null;
  queue: Item[];
  index: number;
  playing: boolean;
  preloadedID: string;
  autoplay: boolean;
  activeTab: FullPlayerTab;
  onTabChange: (tab: FullPlayerTab) => void;
  stream: StreamInfo | null;
  nativeMode: boolean;
  nativeStatus: NativeAudioStatus | null;
  volume: number;
  buffering: boolean;
  resolving: boolean;
  readyState: number;
  bufferedSeconds: number;
  seek: (seconds: number) => void;
  onPick: (index: number) => void;
  onMoveQueue: (from: number, to: number) => void;
  onClearQueue: () => void;
  onToggleAutoplay: (checked: boolean) => void;
  onToggleExclusive: (enabled: boolean) => void;
  renderTrackMenu: (item: Item, index?: number) => React.ReactNode;
  reduceMotion: boolean;
  language: string;
};

export function FullPlayerView({
  item,
  artwork,
  queue,
  index,
  playing,
  preloadedID,
  autoplay,
  activeTab,
  onTabChange,
  stream,
  nativeMode,
  nativeStatus,
  volume,
  buffering,
  resolving,
  readyState,
  bufferedSeconds,
  seek,
  onPick,
  onMoveQueue,
  onClearQueue,
  onToggleAutoplay,
  onToggleExclusive,
  renderTrackMenu,
  reduceMotion,
  language,
}: FullPlayerViewProps) {
  const dragIndex = useRef(-1);
  const en = language === "en";

  const showMotion = Boolean(
    item && artwork?.motionUrl && !reduceMotion,
  );
  const [motionReady, setMotionReady] = useState(false);

  useEffect(() => {
    setMotionReady(false);
  }, [item?.id, artwork?.motionUrl, showMotion]);

  const motionActive = showMotion && motionReady;
  const artColorStyle = resolveArtworkColorStyle(artwork);

  const hasRecommended = queue.some((entry) => entry.recommended);
  const queueSourceLabel =
    hasRecommended && item?.title
      ? `${item.title} Mix`
      : item?.album
        ? item.album
        : item?.title
          ? `${item.title} Mix`
          : en
            ? "Play queue"
            : "Urutan pemutaran";

  return (
    <section
      className={`full-player-screen${motionActive ? " is-motion-active" : ""}`}
      style={artColorStyle}
      aria-label={en ? "Full player" : "Pemutar penuh"}
    >
      <div className="full-player-backdrop" aria-hidden="true">
        <Cover
          item={item}
          srcOverride={artwork?.albumArtworkUrl}
          size={1200}
          className="full-player-backdrop-cover"
        />
        {showMotion && (
          <MotionArtwork
            url={artwork!.motionUrl!}
            fallbackUrl={artwork?.motionFallbackUrl}
            playing={playing}
            className="full-player-backdrop-motion"
          />
        )}
        <div className="full-player-backdrop-bloom" />
      </div>

      <div className="full-player-stage">
        <div className="full-player-hero">
          <div className="full-art">
            <Cover
              item={item}
              srcOverride={artwork?.albumArtworkUrl}
              size={1200}
              priority
              className="full-art-cover"
            />
            {showMotion && (
              <MotionArtwork
                url={artwork!.motionUrl!}
                fallbackUrl={artwork?.motionFallbackUrl}
                playing={playing}
                className="full-art-motion"
                onReadyChange={setMotionReady}
              />
            )}
          </div>
        </div>

        <div className="full-player-panel">
          <Tabs
            value={activeTab}
            onChange={(value) => onTabChange(value as FullPlayerTab)}
            className="full-player-tabs"
          >
            <TabsList className="full-player-tabs-list">
              <Tab value="next">{t(language, "upNext")}</Tab>
              <Tab value="lyrics">{t(language, "lyrics")}</Tab>
              <Tab value="telemetry">{t(language, "telemetry")}</Tab>
            </TabsList>

            <TabPanel
              value="next"
              className="full-player-tab-panel full-player-queue-panel"
            >
              <div className="queue-scroll">
                <div className="queue-header">
                  <div className="queue-header-meta">
                    <span className="queue-header-kicker">
                      {en ? "Playing from" : "Diputar dari"}
                    </span>
                    <strong className="queue-header-source">
                      {queue.length
                        ? queueSourceLabel
                        : en
                          ? "No tracks yet"
                          : "Belum ada lagu"}
                    </strong>
                  </div>

                  {queue.length > 0 && (
                    <button
                      type="button"
                      className="queue-clear-btn"
                      onClick={onClearQueue}
                    >
                      {en ? "Clear" : "Bersihkan"}
                    </button>
                  )}
                </div>

                {!queue.length ? (
                  <div className="queue-empty">
                    <ListMusic size={34} strokeWidth={1.2} />
                    <p>
                      {en
                        ? "Your selected tracks will appear here."
                        : "Lagu pilihanmu akan muncul di sini."}
                    </p>
                    <span>
                      {en
                        ? "Use the track menu to arrange the queue."
                        : "Gunakan menu lagu untuk mengatur giliran."}
                    </span>
                  </div>
                ) : (
                  <div className="queue-list">
                    {queue.map((entry, i) => {
                      const isActive = i === index;
                      return (
                        <div
                          className={`queue-item ${isActive ? "queue-active" : ""}`}
                          key={`${entry.id}-${i}`}
                          draggable
                          onDragStart={(e) => {
                            dragIndex.current = i;
                            e.dataTransfer.effectAllowed = "move";
                          }}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (dragIndex.current >= 0) {
                              onMoveQueue(dragIndex.current, i);
                            }
                            dragIndex.current = -1;
                          }}
                        >
                          <GripVertical className="drag-handle" size={14} />
                          <button
                            type="button"
                            className="queue-song"
                            onClick={() => onPick(i)}
                          >
                            <span className="queue-thumb">
                              <Cover item={entry} size={40} />
                              {isActive && (
                                <span className="queue-thumb-overlay" aria-hidden="true">
                                  {playing ? (
                                    <AudioLines size={15} />
                                  ) : (
                                    <Play size={14} fill="currentColor" />
                                  )}
                                </span>
                              )}
                            </span>
                            <span className="queue-song-copy">
                              <strong>{entry.title}</strong>
                              <small>
                                {preloadedID === entry.id && i === index + 1
                                  ? "Siap diputar · "
                                  : ""}
                                {entry.queueSource === "manual" ? "Antrean · " : ""}
                                {entry.recommended ? "Rekomendasi · " : ""}
                                {entry.artist}
                              </small>
                            </span>
                          </button>
                          <span className="queue-duration">
                            {entry.duration ? time(entry.duration) : ""}
                          </span>
                          <div className="queue-item-menu">
                            {renderTrackMenu(entry, i)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="autoplay-setting">
                <div>
                  <strong>Autoplay</strong>
                  <small>
                    {en
                      ? "Continue with similar music"
                      : "Lanjutkan dengan musik serupa"}
                  </small>
                </div>
                <Switch
                  aria-label="Autoplay"
                  checked={autoplay}
                  onChange={onToggleAutoplay}
                  size="sm"
                />
              </div>
            </TabPanel>

            <TabPanel value="lyrics" className="full-player-tab-panel full-player-lyrics-panel">
              <LyricsPanel
                item={item}
                seek={seek}
                reduceMotion={reduceMotion}
                language={language}
              />
            </TabPanel>

            <TabPanel
              value="telemetry"
              className="full-player-tab-panel full-player-pad"
            >
              <AudioTelemetry
                current={item}
                stream={stream}
                nativeMode={nativeMode}
                nativeStatus={nativeStatus}
                volume={volume}
                buffering={buffering}
                resolving={resolving}
                readyState={readyState}
                bufferedSeconds={bufferedSeconds}
                language={language}
                onToggleExclusive={onToggleExclusive}
              />
            </TabPanel>
          </Tabs>
        </div>
      </div>
    </section>
  );
}
