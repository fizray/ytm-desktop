import { useState } from "react";
import { Slider } from "../ui";
import { time } from "../queue";
import { usePlaybackClock } from "../state/playbackClock";

export type PlayerScrubberProps = {
  fallbackDuration: number;
  disabled: boolean;
  onCommitSeek: (seconds: number) => void;
};

export function PlayerScrubber({
  fallbackDuration,
  disabled,
  onCommitSeek,
}: PlayerScrubberProps) {
  const { position, duration } = usePlaybackClock();
  const [seekPreview, setSeekPreview] = useState<number | null>(null);
  const total = duration || fallbackDuration || 0;
  const displayPos = seekPreview ?? position;

  return (
    <div
      className="seek-row player-edge-scrubber"
      onClick={(event) => event.stopPropagation()}
    >
      <Slider
        aria-label="Posisi pemutaran"
        label={time}
        min={0}
        max={Math.max(total, 1)}
        step={1}
        value={Math.min(displayPos, Math.max(total, 1))}
        disabled={disabled}
        onChange={(value) => setSeekPreview(value)}
        onChangeEnd={(value) => {
          setSeekPreview(null);
          onCommitSeek(value);
        }}
      />
    </div>
  );
}

export function PlayerTimecode({
  fallbackDuration,
}: {
  fallbackDuration: number;
}) {
  const { position, duration } = usePlaybackClock();
  const total = duration || fallbackDuration || 0;
  return (
    <span className="player-timecode" aria-label="Waktu pemutaran">
      {time(position)} / {time(total)}
    </span>
  );
}
