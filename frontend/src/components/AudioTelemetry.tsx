import { AlertCircle } from "lucide-react";
import { Badge, Button, Switch } from "../ui";
import { t } from "../i18n";
import { time } from "../queue";
import { usePlaybackPosition } from "../state/playbackClock";
import type { Item, NativeAudioStatus, StreamInfo } from "../types";

export function parseCodec(mime?: string, language = "id"): string {
  if (!mime) return language === "en" ? "Unavailable" : "Tidak tersedia";
  const match = mime.match(/codecs="?([^",;]+)"?/i);
  if (match) {
    const codec = match[1].toLowerCase();
    if (codec.includes("opus")) return "Opus";
    if (codec.includes("mp4a") || codec.includes("aac")) return "AAC";
    if (codec.includes("flac")) return "FLAC";
    return match[1];
  }
  if (mime.includes("webm")) return "Opus (WebM)";
  if (mime.includes("mp4") || mime.includes("m4a")) return "AAC (MP4)";
  return mime.split(";")[0] || (language === "en" ? "Unknown" : "Tidak diketahui");
}

export type AudioTelemetryProps = {
  current?: Item;
  stream: StreamInfo | null;
  nativeMode: boolean;
  nativeStatus: NativeAudioStatus | null;
  volume: number;
  buffering: boolean;
  resolving: boolean;
  readyState: number;
  bufferedSeconds: number;
  language: string;
  onToggleExclusive?: (enabled: boolean) => void;
};

export function AudioTelemetry({
  current,
  stream,
  nativeMode,
  nativeStatus,
  volume,
  buffering,
  resolving,
  readyState,
  bufferedSeconds,
  language,
  onToggleExclusive,
}: AudioTelemetryProps) {
  const position = usePlaybackPosition();
  const en = language === "en";

  const readinessLabel = nativeMode
    ? nativeStatus?.state ?? (resolving ? "starting" : "stopped")
    : resolving
      ? en ? "Resolving stream" : "Menyiapkan stream"
      : buffering
        ? en ? "Buffering" : "Buffering"
        : readyState >= 4
          ? en ? "Ready (HAVE_ENOUGH_DATA)" : "Siap (HAVE_ENOUGH_DATA)"
          : readyState >= 3
            ? en ? "Playable (HAVE_FUTURE_DATA)" : "Siap putar (HAVE_FUTURE_DATA)"
            : readyState >= 1
              ? en ? "Metadata loaded" : "Metadata dimuat"
              : en ? "Idle" : "Siaga";

  const bufferDisplay = nativeMode
    ? nativeStatus?.seekMode || (en ? "Managed by native pipeline" : "Dikelola pipeline native")
    : bufferedSeconds > 0
      ? `${bufferedSeconds.toFixed(1)} s ${en ? "buffered ahead" : "buffer tersedia"}`
      : readinessLabel;

  return (
    <div className="telemetry-stack">
      <div className="telemetry-head">
        <div>
          <strong className="telemetry-track-title">
            {current?.title ?? (en ? "No active track" : "Tidak ada lagu yang aktif")}
          </strong>
          {current?.artist && (
            <p className="telemetry-track-sub">
              {[
                current.artist,
                current.album,
                current.releaseDate || current.year,
                current.viewCount != null
                  ? `${t(language, "views")}: ${current.viewCount.toLocaleString()}`
                  : "",
                current.likeCount != null
                  ? `${t(language, "likes")}: ${current.likeCount.toLocaleString()}`
                  : "",
                current.commentCount != null
                  ? `${t(language, "comments")}: ${current.commentCount.toLocaleString()}`
                  : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
        <Badge tone={nativeMode ? (nativeStatus?.state === "error" ? "danger" : "accent") : "neutral"}>
          {nativeMode ? "WASAPI Exclusive" : "Shared"}
        </Badge>
      </div>

      {onToggleExclusive && (
        <div className="telemetry-control-row">
          <Switch
            label="Exclusive output"
            description={
              en
                ? "WASAPI Exclusive · PCM 48 kHz (disables crossfade while active)"
                : "WASAPI Exclusive · PCM 48 kHz (menonaktifkan crossfade saat aktif)"
            }
            checked={nativeMode}
            onChange={onToggleExclusive}
            size="sm"
          />
          {nativeMode && (
            <div className="telemetry-native-notes">
              <span className="native-mode-status" role="status">
                Exclusive · PCM 48 kHz · FFmpeg resample · software volume · bukan bit-perfect · posisi{" "}
                {time(nativeStatus?.position ?? position)}
                {nativeStatus?.state === "error" ? ` · ${nativeStatus.error}` : ""}
              </span>
              <span className="native-crossfade-note">
                Crossfade dinonaktifkan selama exclusive output. Preferensi tetap tersimpan untuk shared playback.
              </span>
            </div>
          )}
        </div>
      )}

      <dl className="telemetry-list">
        <div className="audio-detail">
          <dt>{en ? "Source" : "Sumber"}</dt>
          <dd>
            {current
              ? en
                ? "YouTube Music (local relay)"
                : "YouTube Music (relay lokal)"
              : en
                ? "Unavailable"
                : "Tidak tersedia"}
          </dd>
        </div>
        <div className="audio-detail">
          <dt>Codec</dt>
          <dd>{stream?.mime ? parseCodec(stream.mime, language) : (nativeMode ? "Opus" : (en ? "Unavailable" : "Tidak tersedia"))}</dd>
        </div>
        <div className="audio-detail">
          <dt>Bitrate</dt>
          <dd>{stream?.bitrate ? `${Math.round(stream.bitrate / 1000)} kbps` : (nativeMode ? (en ? "Variable (auto)" : "Variabel (auto)") : (en ? "Unavailable" : "Tidak tersedia"))}</dd>
        </div>
        <div className="audio-detail">
          <dt>Sample rate</dt>
          <dd>{stream?.sampleRate ? `${stream.sampleRate} Hz` : (nativeMode ? "48000 Hz" : (en ? "Unavailable" : "Tidak tersedia"))}</dd>
        </div>
        <div className="audio-detail">
          <dt>{en ? "Channels & Bit depth" : "Channel & Bit depth"}</dt>
          <dd>
            {stream?.channels
              ? en
                ? `${stream.channels} ch · 16-bit`
                : `${stream.channels} channel · 16-bit`
              : nativeMode
                ? en
                  ? "2 ch · 16-bit PCM"
                  : "2 channel · 16-bit PCM"
                : en
                  ? "Unavailable"
                  : "Tidak tersedia"}
          </dd>
        </div>
        <div className="audio-detail">
          <dt>{en ? "Output format" : "Format output"}</dt>
          <dd>
            {nativeMode
              ? nativeStatus?.output || "PCM16 stereo 48000 Hz"
              : en
                ? "Shared WebView (system mixer)"
                : "Shared WebView (sistem mixer)"}
          </dd>
        </div>
        <div className="audio-detail">
          <dt>Exclusive mode</dt>
          <dd>
            {nativeMode
              ? en
                ? "Active (WASAPI Exclusive)"
                : "Aktif (WASAPI Exclusive)"
              : en
                ? "Inactive (Shared)"
                : "Nonaktif (Shared)"}
          </dd>
        </div>
        <div className="audio-detail">
          <dt>{en ? "Buffer & readiness" : "Buffer & kesiapan"}</dt>
          <dd>{bufferDisplay}</dd>
        </div>
        <div className="audio-detail">
          <dt>{en ? "Active processing" : "Pemrosesan aktif"}</dt>
          <dd>
            {nativeMode
              ? en
                ? `FFmpeg resample (48 kHz PCM16) · software gain (${Math.round((nativeStatus?.volume ?? volume) * 100)}%) · not bit-perfect`
                : `FFmpeg resample (48 kHz PCM16) · software gain (${Math.round((nativeStatus?.volume ?? volume) * 100)}%) · bukan bit-perfect`
              : en
                ? `Browser HTMLAudioElement · system mixer (${Math.round(volume * 100)}%)`
                : `Browser HTMLAudioElement · sistem mixer (${Math.round(volume * 100)}%)`}
          </dd>
        </div>
        {nativeMode && (
          <div className="audio-detail">
            <dt>{en ? "Handoff / Fallback" : "Handoff / Fallback"}</dt>
            <dd>
              {nativeStatus?.fallback ?? "shared-webview-available"} · {time(nativeStatus?.position ?? position)}
            </dd>
          </div>
        )}
      </dl>

      {nativeMode && nativeStatus?.state === "error" && (
        <div className="telemetry-error" role="alert">
          <AlertCircle size={15} />
          <span>{nativeStatus.error || "Exclusive output error"}</span>
          {onToggleExclusive && (
            <Button size="xs" variant="light" onClick={() => onToggleExclusive(false)}>
              {`Lanjutkan di shared output pada ${time(nativeStatus.position)}`}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
