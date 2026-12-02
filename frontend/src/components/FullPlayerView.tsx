import React, { useEffect, useRef } from "react";
import { AudioLines, ChevronLeft, Disc3, GripVertical, ListMusic, Maximize2 } from "lucide-react";
import { Cover } from "./Cover";
import { AudioTelemetry, parseCodec } from "./AudioTelemetry";
import { LyricsPanel } from "../LyricsPanel";
import { Badge, Button, Switch, Tabs, TabsList, Tab, TabPanel } from "../ui";
import { t } from "../i18n";
import type { ArtworkResult, Item, NativeAudioStatus, StreamInfo } from "../types";

export type FullPlayerTab = "next" | "lyrics" | "telemetry";

export type FullPlayerViewProps = {
  item?: Item;
  artwork: ArtworkResult | null;
  meteredBlocked: boolean;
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
  onBack: () => void;
  onPick: (index: number) => void;
  onMoveQueue: (from: number, to: number) => void;
  onClearQueue: () => void;
  onToggleAutoplay: (checked: boolean) => void;
  onToggleExclusive: (enabled: boolean) => void;
  onFullscreen: () => void;
  onOpenZen: () => void;
  renderTrackMenu: (item: Item, index?: number) => React.ReactNode;
  reduceMotion: boolean;
  language: string;
};

export function FullPlayerView({
  item,
  artwork,
  meteredBlocked,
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
  onBack,
  onPick,
  onMoveQueue,
  onClearQueue,
  onToggleAutoplay,
  onToggleExclusive,
  onFullscreen,
  onOpenZen,
  renderTrackMenu,
  reduceMotion,
  language,
}: FullPlayerViewProps) {
  const dragIndex = useRef(-1);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const en = language === "en";

  const showMotion = Boolean(
    item && artwork?.motionUrl && !meteredBlocked && !reduceMotion,
  );

  useEffect(() => {
    if (!showMotion) return;
    const syncVideo = () => {
      const video = videoRef.current;
      if (!video) return;
      if (document.hidden || reduceMotion) {
        video.pause();
      } else {
        void video.play().catch(() => {});
      }
    };
    syncVideo();
    document.addEventListener("visibilitychange", syncVideo);
    return () => document.removeEventListener("visibilitychange", syncVideo);
  }, [showMotion, artwork?.motionUrl, reduceMotion]);

  const metadata = item
    ? [
        item.releaseDate || item.year || artwork?.year,
        item.viewCount != null
          ? `${t(language, "views")}: ${item.viewCount.toLocaleString()}`
          : "",
        item.likeCount != null
          ? `${t(language, "likes")}: ${item.likeCount.toLocaleString()}`
          : "",
        item.commentCount != null
          ? `${t(language, "comments")}: ${item.commentCount.toLocaleString()}`
          : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const qualityLabel = stream?.mime
    ? `${parseCodec(stream.mime, language)}${stream.bitrate ? ` · ${Math.round(stream.bitrate / 1000)} kbps` : ""}${nativeMode ? " · WASAPI Exclusive" : ""}`
    : nativeMode
      ? "WASAPI Exclusive · PCM 48 kHz"
      : "";

  return (
    <section
      className="full-player-screen"
      aria-label={en ? "Full player" : "Pemutar penuh"}
    >
      <div className="full-player-nav">
        <Button
          variant="subtle"
          leftSection={<ChevronLeft size={16} />}
          onClick={onBack}
        >
          {t(language, "backBrowse")}
        </Button>
        <div className="ui-row-xs">
          <Button
            variant="default"
            size="xs"
            leftSection={<Maximize2 size={14} />}
            onClick={onOpenZen}
          >
            {t(language, "zenFocus")}
          </Button>
          <Button variant="light" size="xs" onClick={onFullscreen}>
            {t(language, "fullscreen")}
          </Button>
        </div>
      </div>

      <div className="full-player-stage">
        <div className="full-player-hero">
          <div className="full-art">
            {showMotion ? (
              <video
                ref={videoRef}
                className="full-art-motion"
                src={artwork!.motionUrl}
                muted
                loop
                playsInline
                autoPlay
              />
            ) : (
              <Cover
                item={item}
                srcOverride={artwork?.albumArtworkUrl}
                size={520}
                priority
                className="full-art-cover"
              />
            )}
          </div>

          <div className="full-copy">
            <div className="full-copy-kicker-row">
              <span className="editorial-hero-kicker">
                {t(language, "nowPlaying").toLocaleUpperCase()}
              </span>
              {qualityLabel && (
                <span className="editorial-format-pill">
                  <Disc3 size={12} />
                  <span>{qualityLabel}</span>
                </span>
              )}
            </div>
            <h2>
              {item?.title || (en ? "No track selected" : "Belum ada lagu")}
            </h2>
            <p className="full-copy-artist">{item?.artist || "ytmd"}</p>
            <p className="full-copy-meta">
              {item
                ? item.album || t(language, "albumUnavailable")
                : en
                  ? "Pick a song to start listening."
                  : "Pilih lagu untuk mulai mendengarkan."}
              {metadata ? ` · ${metadata}` : ""}
            </p>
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
                <div className="queue-label">
                  <span className="queue-label-count">
                    <span>
                      {queue.length
                        ? en
                          ? "Play queue"
                          : "Urutan pemutaran"
                        : en
                          ? "No tracks yet"
                          : "Belum ada lagu"}
                    </span>
                    <Badge tone="neutral">{queue.length}</Badge>
                  </span>
                  {queue.length > 0 && (
                    <button type="button" onClick={onClearQueue}>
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
                    {queue.map((entry, i) => (
                      <div
                        className={`queue-item ${i === index ? "queue-active" : ""}`}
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
                          <Cover item={entry} size={40} />
                          <span>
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
                        {i === index && playing && (
                          <AudioLines
                            size={15}
                            color="var(--ui-accent)"
                            className="queue-playing-icon"
                          />
                        )}
                        {renderTrackMenu(entry, i)}
                      </div>
                    ))}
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

            <TabPanel value="lyrics" className="full-player-tab-panel full-player-pad">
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
