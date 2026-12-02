import {
  AlertCircle,
  ExternalLink,
  Heart,
  Info,
  ListMusic,
  Maximize2,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Cover } from "./Cover";
import { PlayerScrubber } from "./PlayerScrubber";
import { Button, IconButton, Slider, Spinner, Switch } from "../ui";
import { time } from "../queue";
import { t } from "../i18n";
import { usePlaybackPosition } from "../state/playbackClock";
import type { FullPlayerTab } from "./FullPlayerView";
import type { Item, NativeAudioStatus } from "../types";

function NativePositionStatus({
  nativeStatus,
}: {
  nativeStatus: NativeAudioStatus | null;
}) {
  const position = usePlaybackPosition();
  return (
    <span className="native-mode-status" role="status">
      Exclusive · PCM 48 kHz · FFmpeg resample · software volume · bukan bit-perfect · posisi{" "}
      {time(nativeStatus?.position ?? position)}
      {nativeStatus?.state === "error" ? ` · ${nativeStatus.error}` : ""}
    </span>
  );
}

export type PlayerDockProps = {
  current?: Item;
  artworkUrl?: string;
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
  activePlayerTab: FullPlayerTab;
  infoOpen: boolean;
  zenOpen: boolean;
  playError: string;
  language: string;
  onOpenPlayer: () => void;
  onOpenQueue: () => void;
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
  onOpenLyrics: () => void;
  onOpenInfo: () => void;
  onOpenZen: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onRetryPlay: () => void;
  onDismissError: () => void;
};

export function PlayerDock({
  current,
  artworkUrl,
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
  activePlayerTab,
  infoOpen,
  zenOpen,
  playError,
  language,
  onOpenPlayer,
  onOpenQueue,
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
  onOpenLyrics,
  onOpenInfo,
  onOpenZen,
  onVolumeChange,
  onToggleMute,
  onOpenSettings,
  onRetryPlay,
  onDismissError,
}: PlayerDockProps) {
  return (
    <footer className="player-bar" aria-label="Media dock">
      {playError && (
        <div className="playback-error" role="alert">
          <AlertCircle size={15} />
          <span>{playError}</span>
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

      <div className="player-track">
        <button
          type="button"
          className="player-track-trigger"
          title={language === "en" ? "Open full player" : "Buka pemutar penuh"}
          onClick={onOpenPlayer}
        >
          <Cover item={current} srcOverride={artworkUrl} size={48} />
          <div className="player-track-copy">
            <strong>{current?.title || "Pilih lagu pertamamu"}</strong>
            <small>{current?.artist || "ytmd · siap memutar"}</small>
          </div>
        </button>
        <IconButton
          label={currentLiked ? "Hapus like" : "Sukai lagu"}
          disabled={!current || !canLike}
          active={currentLiked}
          onClick={onLike}
        >
          <Heart size={16} fill={currentLiked ? "currentColor" : "none"} />
        </IconButton>
      </div>

      <div
        className={`player-center ${buffering || resolving ? "is-buffering" : ""}`}
      >
        <div className="transport">
          <IconButton label="Acak" active={shuffle} onClick={onToggleShuffle}>
            <Shuffle size={16} />
          </IconButton>
          <IconButton
            label="Lagu sebelumnya"
            disabled={!current || resolving}
            onClick={onPrevious}
          >
            <SkipBack size={18} fill="currentColor" />
          </IconButton>
          <button
            type="button"
            className="main-play"
            aria-label={playbackRequested || playing ? "Pause" : "Putar"}
            disabled={!current || !ready}
            onClick={onTogglePlay}
          >
            {resolving || buffering ? (
              <Spinner size={16} />
            ) : playbackRequested || playing ? (
              <Pause size={18} fill="currentColor" />
            ) : (
              <Play size={18} fill="currentColor" />
            )}
          </button>
          <IconButton
            label="Lagu berikutnya"
            disabled={!current || resolving}
            onClick={onNext}
          >
            <SkipForward size={18} fill="currentColor" />
          </IconButton>
          <IconButton
            label={`Repeat: ${repeat}`}
            active={repeat !== "off"}
            onClick={onCycleRepeat}
          >
            {repeat === "one" ? <Repeat1 size={16} /> : <Repeat size={16} />}
          </IconButton>
        </div>

        {(buffering || resolving) && (
          <div className="buffer-status" role="status">
            {resolving ? "Menyiapkan audio…" : "Buffering…"}
          </div>
        )}

        {nativeMode && (
          <div className="native-dock-notices">
            <NativePositionStatus nativeStatus={nativeStatus} />
            <span className="native-crossfade-note">
              Crossfade dinonaktifkan selama exclusive output. Preferensi tetap tersimpan untuk shared playback.
            </span>
            {nativeStatus?.state === "error" && (
              <Button
                size="xs"
                variant="light"
                onClick={() => onToggleExclusive(false)}
              >
                Lanjutkan di shared output pada {time(nativeStatus.position)}
              </Button>
            )}
          </div>
        )}

        <PlayerScrubber
          fallbackDuration={current?.duration || 0}
          disabled={!hasSource}
          onCommitSeek={onCommitSeek}
        />
      </div>

      <div className="player-tools">
        <Switch
          aria-label="Exclusive output"
          checked={nativeMode}
          onChange={onToggleExclusive}
          size="sm"
        />
        <IconButton label="Stop" onClick={onStop}>
          <Square size={14} fill="currentColor" />
        </IconButton>
        <IconButton label={t(language, "zenFocus")} active={zenOpen} onClick={onOpenZen}>
          <Maximize2 size={16} />
        </IconButton>
        <IconButton label="Fullscreen" onClick={onFullscreen}>
          <ExternalLink size={16} />
        </IconButton>
        <IconButton
          label="Buka antrean"
          active={playerOpen && activePlayerTab === "next"}
          onClick={onOpenQueue}
        >
          <ListMusic size={16} />
        </IconButton>
        <IconButton
          label="Lirik"
          active={playerOpen && activePlayerTab === "lyrics"}
          onClick={onOpenLyrics}
        >
          <Music2 size={16} />
        </IconButton>
        <IconButton
          label="Informasi audio"
          active={infoOpen}
          disabled={!current}
          onClick={onOpenInfo}
        >
          <Info size={16} />
        </IconButton>
        <IconButton
          label={volume === 0 ? "Aktifkan suara" : "Bisukan"}
          onClick={onToggleMute}
        >
          {volume ? <Volume2 size={17} /> : <VolumeX size={17} />}
        </IconButton>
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
        <IconButton label={t(language, "settings")} onClick={onOpenSettings}>
          <Settings size={16} />
        </IconButton>
      </div>
    </footer>
  );
}
