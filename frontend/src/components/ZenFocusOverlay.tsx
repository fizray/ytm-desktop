import { useEffect, useRef } from "react";
import { Heart, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { Cover } from "./Cover";
import { PlayerScrubber } from "./PlayerScrubber";
import { parseCodec } from "./AudioTelemetry";
import { LyricsPanel } from "../LyricsPanel";
import { IconButton } from "../ui";
import { t } from "../i18n";
import type { ArtworkResult, Item, StreamInfo } from "../types";

export type ZenFocusOverlayProps = {
  open: boolean;
  item?: Item;
  artwork: ArtworkResult | null;
  stream: StreamInfo | null;
  nativeMode: boolean;
  playing: boolean;
  liked: boolean;
  canLike: boolean;
  hasSource: boolean;
  meteredBlocked: boolean;
  reduceMotion: boolean;
  language: string;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onLike: () => void;
  onSeek: (seconds: number) => void;
};

export function ZenFocusOverlay({
  open,
  item,
  artwork,
  stream,
  nativeMode,
  playing,
  liked,
  canLike,
  hasSource,
  meteredBlocked,
  reduceMotion,
  language,
  onClose,
  onTogglePlay,
  onPrevious,
  onNext,
  onLike,
  onSeek,
}: ZenFocusOverlayProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const showMotion = Boolean(
    open && artwork?.motionUrl && !meteredBlocked && !reduceMotion,
  );

  useEffect(() => {
    if (!open) return;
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
  }, [open, showMotion, artwork?.motionUrl, reduceMotion]);

  if (!open) return null;

  const en = language === "en";

  return (
    <section
      className="zen-overlay"
      role="region"
      aria-label={en ? "Zen Focus Mode" : "Mode Zen Focus"}
    >
      <header className="zen-topbar">
        <div className="zen-brand">
          <span className="zen-brand-mark">ytmd</span>
          <span className="zen-brand-sep">/</span>
          <span className="zen-brand-mode">{t(language, "zenFocus")}</span>
        </div>
        <button
          type="button"
          className="zen-close-btn"
          onClick={onClose}
          aria-label={t(language, "exitZen")}
        >
          <X size={16} />
          <span>{t(language, "exitZen")}</span>
          <kbd className="ui-kbd">Esc</kbd>
        </button>
      </header>

      <div className="zen-stage">
        <div className="zen-art-column">
          <div className="zen-media-frame">
            {showMotion ? (
              <video
                ref={videoRef}
                className="zen-motion-video"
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
                size={360}
                priority
                className="zen-cover"
              />
            )}
          </div>

          <div className="zen-meta">
            <h1 className="zen-title">
              {item?.title || (en ? "No track selected" : "Belum ada lagu")}
            </h1>
            <p className="zen-artist">{item?.artist || "ytmd"}</p>
            <p className="zen-submeta">
              {[
                item?.album,
                artwork?.year || item?.year,
                stream?.mime ? parseCodec(stream.mime, language) : null,
                nativeMode ? "WASAPI Exclusive" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>

          <div className="zen-transport">
            <div className="zen-transport-buttons">
              <IconButton label="Lagu sebelumnya" disabled={!item} onClick={onPrevious}>
                <SkipBack size={20} fill="currentColor" />
              </IconButton>
              <button
                type="button"
                className="zen-play-btn"
                aria-label={playing ? "Pause" : "Putar"}
                disabled={!item}
                onClick={onTogglePlay}
              >
                {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
              </button>
              <IconButton label="Lagu berikutnya" disabled={!item} onClick={onNext}>
                <SkipForward size={20} fill="currentColor" />
              </IconButton>
              <IconButton
                label={liked ? "Hapus like" : "Sukai lagu"}
                active={liked}
                disabled={!item || !canLike}
                onClick={onLike}
              >
                <Heart size={18} fill={liked ? "currentColor" : "none"} />
              </IconButton>
            </div>

            <PlayerScrubber
              fallbackDuration={item?.duration || 0}
              disabled={!hasSource}
              onCommitSeek={onSeek}
            />
          </div>
        </div>

        <div className="zen-lyrics-column">
          <LyricsPanel
            item={item}
            seek={onSeek}
            reduceMotion={reduceMotion}
            language={language}
            variant="zen"
          />
        </div>
      </div>
    </section>
  );
}
