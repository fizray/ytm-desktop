import { useEffect, useRef } from "react";
import { Disc3, Heart, Maximize2, Pause, Play } from "lucide-react";
import { Cover } from "./Cover";
import { parseCodec } from "./AudioTelemetry";
import { Button, IconButton } from "../ui";
import { t } from "../i18n";
import type { ArtworkResult, Item, StreamInfo } from "../types";

export type EditorialHeroProps = {
  item: Item;
  playing: boolean;
  liked: boolean;
  canLike: boolean;
  artwork: ArtworkResult | null;
  stream: StreamInfo | null;
  nativeMode: boolean;
  meteredBlocked: boolean;
  reduceMotion: boolean;
  language: string;
  onPlayToggle: () => void;
  onLike: () => void;
  onOpenZen: () => void;
};

export function EditorialHero({
  item,
  playing,
  liked,
  canLike,
  artwork,
  stream,
  nativeMode,
  meteredBlocked,
  reduceMotion,
  language,
  onPlayToggle,
  onLike,
  onOpenZen,
}: EditorialHeroProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const showMotion = Boolean(
    artwork?.motionUrl && !meteredBlocked && !reduceMotion,
  );
  const en = language === "en";

  useEffect(() => {
    const syncPlayback = () => {
      const video = videoRef.current;
      if (!video) return;
      if (document.hidden || reduceMotion) {
        video.pause();
      } else {
        void video.play().catch(() => {});
      }
    };
    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    return () => document.removeEventListener("visibilitychange", syncPlayback);
  }, [showMotion, artwork?.motionUrl, reduceMotion]);

  const qualityLabel = stream?.mime
    ? `${parseCodec(stream.mime, language)}${stream.bitrate ? ` · ${Math.round(stream.bitrate / 1000)} kbps` : ""}${nativeMode ? " · WASAPI Exclusive" : ""}`
    : nativeMode
      ? "WASAPI Exclusive · PCM 48 kHz"
      : item.album || "YouTube Music";

  return (
    <section className="editorial-hero" aria-label={en ? "Featured recording" : "Rekaman pilihan"}>
      <div className="editorial-hero-media">
        {showMotion ? (
          <video
            ref={videoRef}
            className="editorial-hero-canvas"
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
            size={212}
            priority
            className="editorial-hero-cover"
          />
        )}
        <button
          type="button"
          className="editorial-hero-fab"
          aria-label={`${playing ? t(language, "pause") : t(language, "play")} ${item.title}`}
          onClick={onPlayToggle}
        >
          {playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
        </button>
      </div>

      <div className="editorial-hero-body">
        <div className="editorial-hero-kicker">
          {en ? "NOW CURATED" : "PILIHAN EDITORIAL"}
          {artwork?.year || item.year ? ` · ${artwork?.year || item.year}` : ""}
        </div>
        <h2 className="editorial-hero-title">{item.title}</h2>
        <p className="editorial-hero-artist">
          {item.artist}
          {item.album ? ` · ${item.album}` : ""}
        </p>

        <div className="editorial-hero-actions">
          <Button
            variant="primary"
            size="sm"
            aria-label={`${playing ? t(language, "pause") : t(language, "play")} ${item.title}`}
            leftSection={playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
            onClick={onPlayToggle}
          >
            {playing ? t(language, "pause") : t(language, "play")}
          </Button>
          <Button
            variant="default"
            size="sm"
            leftSection={<Maximize2 size={15} />}
            onClick={onOpenZen}
          >
            {t(language, "zenFocus")}
          </Button>
          <IconButton
            label={liked ? "Hapus like" : "Sukai lagu"}
            active={liked}
            disabled={!canLike}
            variant="default"
            onClick={onLike}
          >
            <Heart size={16} fill={liked ? "currentColor" : "none"} />
          </IconButton>
          <span className="editorial-format-pill">
            <Disc3 size={13} />
            <span>{qualityLabel}</span>
          </span>
        </div>
      </div>
    </section>
  );
}
