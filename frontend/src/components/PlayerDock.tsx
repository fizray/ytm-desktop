import type React from "react";
import {
  AlertCircle,
  Disc3,
  Heart,
  ListEnd,
  ListMusic,
  ListPlus,
  MoreVertical,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  UserRound,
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
  onAddToPlaylist: () => void;
  onPlayNext: (item: Item) => void;
  onAddToQueue: (item: Item) => void;
  onGoToArtist: (item: Item) => void;
  onGoToAlbum: (item: Item) => void;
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
  onAddToPlaylist,
  onPlayNext,
  onAddToQueue,
  onGoToArtist,
  onGoToAlbum,
  onVolumeChange,
  onToggleMute,
  onRetryPlay,
  onDismissError,
}: PlayerDockProps) {
  const en = language === "en";
  const yearLabel = current
    ? String(current.releaseDate || current.year || artworkYear || "").trim()
    : "";

  const metaParts: Array<
    | { key: string; label: string; onClick?: () => void }
  > = [];
  if (current) {
    if (current.artist) {
      metaParts.push({
        key: "artist",
        label: current.artist,
        onClick: current.artistBrowseId ? () => onGoToArtist(current) : undefined,
      });
    }
    if (current.album) {
      metaParts.push({
        key: "album",
        label: current.album,
        onClick: current.albumBrowseId ? () => onGoToAlbum(current) : undefined,
      });
    }
    if (yearLabel) {
      metaParts.push({ key: "year", label: yearLabel });
    }
  }

  function handleBarClick(event: React.MouseEvent<HTMLElement>) {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (
      target.closest(
        'button, a, input, [role="slider"], [role="menu"], [role="menuitem"], .player-edge-scrubber, .playback-error, .player-track-info, .volume-control',
      )
    ) {
      return;
    }
    onTogglePlayer();
  }

  return (
    <footer
      className="player-bar"
      aria-label="Media dock"
      onClick={handleBarClick}
    >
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
          size="lg"
          disabled={!current || resolving}
          onClick={onPrevious}
        >
          <SkipBack size={22} fill="currentColor" />
        </IconButton>

        <button
          type="button"
          className="main-play"
          aria-label={playbackRequested || playing ? "Pause" : "Putar"}
          disabled={!current || !ready}
          onClick={onTogglePlay}
        >
          {resolving || buffering ? (
            <Spinner size={20} />
          ) : playbackRequested || playing ? (
            <Pause size={28} fill="currentColor" />
          ) : (
            <Play size={28} fill="currentColor" />
          )}
        </button>

        <IconButton
          label="Lagu berikutnya"
          size="lg"
          disabled={!current || resolving}
          onClick={onNext}
        >
          <SkipForward size={22} fill="currentColor" />
        </IconButton>

        <PlayerTimecode fallbackDuration={current?.duration || 0} />

        {(buffering || resolving) && (
          <span className="buffer-status" role="status">
            {resolving ? "Menyiapkan audio…" : "Buffering…"}
          </span>
        )}
      </div>

      <div className="player-track">
        <div className="player-track-info">
          <Cover item={current} srcOverride={artworkUrl} size={48} />
          <div className="player-track-copy">
            <strong className="player-track-title">
              {current?.title || (en ? "Pick your first song" : "Pilih lagu pertamamu")}
            </strong>
            <div className="player-track-meta">
              {!current ? (
                <span className="player-meta-text">ytmd</span>
              ) : (
                metaParts.map((part, idx) => (
                  <span key={part.key} className="player-meta-item">
                    {idx > 0 && (
                      <span className="player-meta-sep" aria-hidden="true">
                        {" · "}
                      </span>
                    )}
                    {part.onClick ? (
                      <button
                        type="button"
                        className="player-meta-link"
                        onClick={part.onClick}
                      >
                        {part.label}
                      </button>
                    ) : (
                      <span className="player-meta-text">{part.label}</span>
                    )}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

        <IconButton
          label={currentLiked ? "Hapus like" : "Sukai lagu"}
          size="lg"
          disabled={!current || !canLike}
          active={currentLiked}
          onClick={onLike}
        >
          <Heart size={20} fill={currentLiked ? "currentColor" : "none"} />
        </IconButton>

        <Menu
          align="end"
          trigger={(props) => (
            <button
              type="button"
              ref={props.ref}
              className="ui-icon-btn ui-icon-btn--subtle ui-icon-btn--lg"
              aria-label={en ? "More player actions" : "Opsi pemutar lainnya"}
              aria-haspopup={props["aria-haspopup"]}
              aria-expanded={props["aria-expanded"]}
              onClick={props.onClick}
            >
              <MoreVertical size={20} />
            </button>
          )}
        >
          <MenuItem
            leftSection={<ListMusic size={15} />}
            disabled={!current}
            onClick={() => current && onPlayNext(current)}
          >
            {t(language, "playNext")}
          </MenuItem>
          <MenuItem
            leftSection={<ListEnd size={15} />}
            disabled={!current}
            onClick={() => current && onAddToQueue(current)}
          >
            {t(language, "addToQueue")}
          </MenuItem>
          <MenuItem
            leftSection={<ListPlus size={15} />}
            disabled={!current || !canLike}
            onClick={onAddToPlaylist}
          >
            {t(language, "saveToPlaylist")}
          </MenuItem>
          <MenuDivider />
          <MenuItem
            leftSection={<Disc3 size={15} />}
            disabled={!current?.albumBrowseId}
            onClick={() => current?.albumBrowseId && onGoToAlbum(current)}
          >
            {t(language, "goToAlbum")}
          </MenuItem>
          <MenuItem
            leftSection={<UserRound size={15} />}
            disabled={!current?.artistBrowseId}
            onClick={() => current?.artistBrowseId && onGoToArtist(current)}
          >
            {t(language, "goToArtist")}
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
            size="lg"
            onClick={onToggleMute}
          >
            {volume ? <Volume2 size={20} /> : <VolumeX size={20} />}
          </IconButton>
        </div>

        <IconButton
          label={`Repeat: ${repeat}`}
          size="lg"
          active={repeat !== "off"}
          onClick={onCycleRepeat}
        >
          {repeat === "one" ? <Repeat1 size={20} /> : <Repeat size={20} />}
        </IconButton>

        <IconButton label="Acak" size="lg" active={shuffle} onClick={onToggleShuffle}>
          <Shuffle size={20} />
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
          <svg width="16" height="16" viewBox="0 0 14 14" aria-hidden="true">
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
