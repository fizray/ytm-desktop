import {
  Activity,
  AlertCircle,
  Heart,
  ListPlus,
  Maximize,
  MoreVertical,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Cover } from "./Cover";
import { PlayerScrubber, PlayerTimecode } from "./PlayerScrubber";
import { IconButton, Menu, MenuDivider, MenuItem, Slider, Spinner } from "../ui";
import { time } from "../queue";
import { t } from "../i18n";
import type { Item, NativeAudioStatus } from "../types";

export type PlayerDockProps = {
  current?: Item;
  artworkUrl?: string;
  artworkYear?: number;
  currentLiked: boolean;
  canLike: boolean;
  ready: boolean;
  playing: boolean;
  playbackRequested: boolean;
  resolving: boolean;
  buffering: boolean;
  hasSource: boolean;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  volume: number;
  nativeMode: boolean;
  nativeStatus: NativeAudioStatus | null;
  playerOpen: boolean;
  playError: string;
  language: string;
  onTogglePlayer: () => void;
  onLike: () => void;
  onToggleShuffle: () => void;
  onPrevious: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onCycleRepeat: () => void;
  onCommitSeek: (seconds: number) => void;
  onToggleExclusive: (enabled: boolean) => void;
  onStop: () => void;
  onFullscreen: () => void;
  onOpenTelemetry: () => void;
  onAddToPlaylist: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onRetryPlay: () => void;
  onDismissError: () => void;
};

export function PlayerDock({
  current,
  artworkUrl,
  artworkYear,
  currentLiked,
  canLike,
  ready,
  playing,
  playbackRequested,
  resolving,
  buffering,
  hasSource,
  shuffle,
  repeat,
  volume,
  nativeMode,
  nativeStatus,
  playerOpen,
  playError,
  language,
  onTogglePlayer,
  onLike,
  onToggleShuffle,
  onPrevious,
  onTogglePlay,
  onNext,
  onCycleRepeat,
  onCommitSeek,
  onToggleExclusive,
  onStop,
  onFullscreen,
  onOpenTelemetry,
  onAddToPlaylist,
  onVolumeChange,
  onToggleMute,
  onRetryPlay,
  onDismissError,
}: PlayerDockProps) {
  const en = language === "en";
  const trackSubtitle = current
    ? [current.artist, current.album, current.releaseDate || current.year || artworkYear]
        .filter(Boolean)
        .join(" · ")
    : "ytmd";

  return (
    <footer className="player-bar" aria-label="Media dock">
      <PlayerScrubber
        fallbackDuration={current?.duration || 0}
        disabled={!hasSource}
        onCommitSeek={onCommitSeek}
      />

      {playError && (
        <div className="playback-error" role="alert">
          <AlertCircle size={15} />
          <span>{playError}</span>
          {nativeMode && nativeStatus?.state === "error" && (
            <button type="button" onClick={() => onToggleExclusive(false)}>
              Lanjutkan di shared output pada {time(nativeStatus.position)}
            </button>
          )}
          <button type="button" onClick={onRetryPlay}>
            Coba lagi
          </button>
          <button
            type="button"
            aria-label="Tutup pesan playback"
            onClick={onDismissError}
          >
            <X size={15} />
          </button>
        </div>
      )}

      <div className={`player-left ${buffering || resolving ? "is-buffering" : ""}`}>
        <IconButton
          label="Lagu sebelumnya"
          disabled={!current || resolving}
          onClick={onPrevious}
        >
          <SkipBack size={19} fill="currentColor" />
        </IconButton>

        <button
          type="button"
          className="main-play"
          aria-label={playbackRequested || playing ? "Pause" : "Putar"}
          disabled={!current || !ready}
          onClick={onTogglePlay}
        >
          {resolving || buffering ? (
            <Spinner size={18} />
          ) : playbackRequested || playing ? (
            <Pause size={24} fill="currentColor" />
          ) : (
            <Play size={24} fill="currentColor" />
          )}
        </button>

        <IconButton
          label="Lagu berikutnya"
          disabled={!current || resolving}
          onClick={onNext}
        >
          <SkipForward size={19} fill="currentColor" />
        </IconButton>

        <PlayerTimecode fallbackDuration={current?.duration || 0} />

        {(buffering || resolving) && (
          <span className="buffer-status" role="status">
            {resolving ? "Menyiapkan audio…" : "Buffering…"}
          </span>
        )}
      </div>

      <div className="player-track">
        <button
          type="button"
          className="player-track-trigger"
          title={
            playerOpen
              ? en
                ? "Close full player"
                : "Tutup pemutar penuh"
              : en
                ? "Open full player"
                : "Buka pemutar penuh"
          }
          onClick={onTogglePlayer}
        >
          <Cover item={current} srcOverride={artworkUrl} size={40} />
          <div className="player-track-copy">
            <strong>
              {current?.title || (en ? "Pick your first song" : "Pilih lagu pertamamu")}
            </strong>
            <small>{trackSubtitle}</small>
          </div>
        </button>

        <IconButton
          label={currentLiked ? "Hapus like" : "Sukai lagu"}
          disabled={!current || !canLike}
          active={currentLiked}
          onClick={onLike}
        >
          <Heart size={17} fill={currentLiked ? "currentColor" : "none"} />
        </IconButton>

        <Menu
          align="end"
          trigger={(props) => (
            <button
              type="button"
              ref={props.ref}
              className="ui-icon-btn ui-icon-btn--subtle ui-icon-btn--md"
              aria-label={en ? "More player actions" : "Opsi pemutar lainnya"}
              aria-haspopup={props["aria-haspopup"]}
              aria-expanded={props["aria-expanded"]}
              onClick={props.onClick}
            >
              <MoreVertical size={17} />
            </button>
          )}
        >
          <MenuItem
            leftSection={<Square size={14} />}
            disabled={!current}
            onClick={onStop}
          >
            Stop
          </MenuItem>
          <MenuItem
            leftSection={<Activity size={14} />}
            disabled={!current}
            onClick={onOpenTelemetry}
          >
            {t(language, "audioInfo")}
          </MenuItem>
          <MenuItem
            leftSection={<ListPlus size={14} />}
            disabled={!current || !canLike}
            onClick={onAddToPlaylist}
          >
            {en ? "Add to playlist" : "Tambahkan ke playlist"}
          </MenuItem>
          <MenuDivider />
          <MenuItem
            leftSection={<Maximize size={14} />}
            onClick={onFullscreen}
          >
            {t(language, "fullscreen")}
          </MenuItem>
        </Menu>
      </div>

      <div className="player-tools">
        <div className="volume-control">
          <div className="volume-slider-wrap">
            <Slider
              aria-label="Volume"
              className="volume-slider"
              min={0}
              max={100}
              step={1}
              value={Math.round(volume * 100)}
              onChange={(value) => onVolumeChange(value / 100)}
              label={(value) => `${Math.round(value)}%`}
            />
          </div>
          <IconButton
            label={volume === 0 ? "Aktifkan suara" : "Bisukan"}
            onClick={onToggleMute}
          >
            {volume ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </IconButton>
        </div>

        <IconButton
          label={`Repeat: ${repeat}`}
          active={repeat !== "off"}
          onClick={onCycleRepeat}
        >
          {repeat === "one" ? <Repeat1 size={18} /> : <Repeat size={18} />}
        </IconButton>

        <IconButton label="Acak" active={shuffle} onClick={onToggleShuffle}>
          <Shuffle size={18} />
        </IconButton>

        <button
          type="button"
          className={`player-chevron-btn ${playerOpen ? "is-open" : ""}`}
          aria-label={
            playerOpen
              ? en
                ? "Close full player"
                : "Tutup pemutar penuh"
              : en
                ? "Open full player"
                : "Buka pemutar penuh"
          }
          aria-expanded={playerOpen}
          onClick={onTogglePlayer}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            {playerOpen ? (
              <polygon points="2.5,4.5 11.5,4.5 7,10" fill="currentColor" />
            ) : (
              <polygon points="2.5,9.5 11.5,9.5 7,4" fill="currentColor" />
            )}
          </svg>
        </button>
      </div>
    </footer>
  );
}
