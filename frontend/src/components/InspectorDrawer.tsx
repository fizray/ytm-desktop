import React, { useRef } from "react";
import { AudioLines, GripVertical, ListMusic, X } from "lucide-react";
import { Cover } from "./Cover";
import { AudioTelemetry } from "./AudioTelemetry";
import { LyricsPanel } from "../LyricsPanel";
import { Badge, Button, IconButton, Switch, Tabs, TabsList, Tab, TabPanel } from "../ui";
import { t } from "../i18n";
import type { Item, NativeAudioStatus, StreamInfo } from "../types";

export type InspectorTab = "queue" | "lyrics" | "telemetry";

export type InspectorDrawerProps = {
  open: boolean;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  playerMode: "full" | "compact";
  queue: Item[];
  currentIndex: number;
  current?: Item;
  playing: boolean;
  preloadedID: string;
  autoplay: boolean;
  stream: StreamInfo | null;
  nativeMode: boolean;
  nativeStatus: NativeAudioStatus | null;
  volume: number;
  buffering: boolean;
  resolving: boolean;
  readyState: number;
  bufferedSeconds: number;
  reduceMotion: boolean;
  language: string;
  onClose: () => void;
  onPickQueue: (index: number) => void;
  onMoveQueue: (from: number, to: number) => void;
  onClearQueue: () => void;
  onToggleAutoplay: (checked: boolean) => void;
  onOpenLyricsModal: () => void;
  onSeek: (seconds: number) => void;
  onToggleExclusive: (enabled: boolean) => void;
  renderTrackMenu: (item: Item, index?: number) => React.ReactNode;
};

export function InspectorDrawer({
  open,
  activeTab,
  onTabChange,
  playerMode,
  queue,
  currentIndex,
  current,
  playing,
  preloadedID,
  autoplay,
  stream,
  nativeMode,
  nativeStatus,
  volume,
  buffering,
  resolving,
  readyState,
  bufferedSeconds,
  reduceMotion,
  language,
  onClose,
  onPickQueue,
  onMoveQueue,
  onClearQueue,
  onToggleAutoplay,
  onOpenLyricsModal,
  onSeek,
  onToggleExclusive,
  renderTrackMenu,
}: InspectorDrawerProps) {
  const dragIndex = useRef(-1);

  if (!open) return null;

  return (
    <aside className="queue-panel" aria-label="Antrean pemutaran">
      <div className="queue-heading">
        <h2>{playerMode === "compact" ? "Now Playing" : "Up next"}</h2>
        <Badge tone="neutral">{queue.length}</Badge>
        <IconButton label="Tutup antrean" onClick={onClose} className="queue-close-btn">
          <X size={16} />
        </IconButton>
      </div>

      <Tabs
        value={activeTab}
        onChange={(value) => onTabChange(value as InspectorTab)}
        className="inspector-tabs"
      >
        <TabsList className="inspector-tabs-list">
          <Tab value="queue">{t(language, "upNext")}</Tab>
          <Tab value="lyrics">{t(language, "lyrics")}</Tab>
          <Tab value="telemetry">{t(language, "telemetry")}</Tab>
        </TabsList>

        <TabPanel value="queue" className="inspector-tab-panel">
          <div className="queue-scroll">
            {playerMode === "compact" && current && (
              <section className="compact-now-playing">
                <Cover item={current} size={220} />
                <h2>{current.title}</h2>
                <p>{current.artist}</p>
                <Button size="xs" variant="default" onClick={onOpenLyricsModal}>
                  Lyrics
                </Button>
                <h3>Up next</h3>
                {queue.slice(currentIndex + 1, currentIndex + 4).map((item, i) => (
                  <div className="compact-next" key={`${item.id}-${i}`}>
                    <Cover item={item} size={42} />
                    <span>{item.title}</span>
                  </div>
                ))}
              </section>
            )}

            {playerMode !== "compact" && (
              <>
                {current && (
                  <>
                    <div className="queue-label">Sedang diputar</div>
                    <div className="now-playing-item">
                      <Cover item={current} size={44} />
                      <div className="now-playing-copy">
                        <strong>{current.title}</strong>
                        <small>{current.artist}</small>
                      </div>
                      {playing && <AudioLines size={16} color="var(--ui-accent)" />}
                    </div>
                  </>
                )}

                <div className="queue-label">
                  <span>{queue.length ? "Urutan pemutaran" : "Belum ada lagu"}</span>
                  {queue.length > 0 && (
                    <button type="button" onClick={onClearQueue}>
                      Bersihkan
                    </button>
                  )}
                </div>

                {!queue.length ? (
                  <div className="queue-empty">
                    <ListMusic size={34} strokeWidth={1.2} />
                    <p>Lagu pilihanmu akan muncul di sini.</p>
                    <span>Gunakan menu lagu untuk mengatur giliran.</span>
                  </div>
                ) : (
                  <div className="queue-list">
                    {queue.map((item, index) => (
                      <div
                        className={`queue-item ${index === currentIndex ? "queue-active" : ""}`}
                        key={`${item.id}-${index}`}
                        draggable
                        onDragStart={(e) => {
                          dragIndex.current = index;
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragIndex.current >= 0) {
                            onMoveQueue(dragIndex.current, index);
                          }
                          dragIndex.current = -1;
                        }}
                      >
                        <GripVertical className="drag-handle" size={13} />
                        <button
                          type="button"
                          className="queue-song"
                          onClick={() => onPickQueue(index)}
                        >
                          <Cover item={item} size={36} />
                          <span>
                            <strong>{item.title}</strong>
                            <small>
                              {preloadedID === item.id && index === currentIndex + 1
                                ? "Siap diputar · "
                                : ""}
                              {item.queueSource === "manual" ? "Antrean · " : ""}
                              {item.recommended ? "Rekomendasi · " : ""}
                              {item.artist}
                            </small>
                          </span>
                        </button>
                        {renderTrackMenu(item, index)}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="autoplay-setting">
            <div>
              <strong>Autoplay</strong>
              <small>Lanjutkan dengan musik serupa</small>
            </div>
            <Switch
              aria-label="Autoplay"
              checked={autoplay}
              onChange={onToggleAutoplay}
              size="sm"
            />
          </div>
        </TabPanel>

        <TabPanel value="lyrics" className="inspector-tab-panel inspector-pad">
          <LyricsPanel
            item={current}
            seek={onSeek}
            reduceMotion={reduceMotion}
            language={language}
          />
        </TabPanel>

        <TabPanel value="telemetry" className="inspector-tab-panel inspector-pad">
          <AudioTelemetry
            current={current}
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
    </aside>
  );
}
