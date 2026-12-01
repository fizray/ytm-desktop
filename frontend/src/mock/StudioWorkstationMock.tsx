import React, { useEffect, useRef, useState } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Kbd,
  Slider,
  Stack,
  Switch,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Disc,
  FolderOpen,
  Headphones,
  Heart,
  Info,
  Languages,
  ListMusic,
  Mic2,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  Search,
  Settings,
  Shuffle,
  Sliders,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import {
  MOCK_TRACKS,
  MOCK_TELEMETRY,
  type MockTrack,
  type MockLyricLine,
} from "./mockData";

interface StudioWorkstationMockProps {
  uiState?: "normal" | "empty" | "loading" | "error";
  onStateChange?: (state: "normal" | "empty" | "loading" | "error") => void;
}

export default function StudioWorkstationMock({
  uiState = "normal",
  onStateChange,
}: StudioWorkstationMockProps) {
  const [tracks, setTracks] = useState<MockTrack[]>(MOCK_TRACKS);
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [position, setPosition] = useState(24);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<"off" | "all" | "one">("all");
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({ "track-1": true });
  const [searchQuery, setSearchQuery] = useState("");
  const [inspectorTab, setInspectorTab] = useState<"queue" | "telemetry" | "lyrics">("lyrics");
  const [wasapiExclusive, setWasapiExclusive] = useState(true);
  const [lyricLangMode, setLyricLangMode] = useState<"original" | "romaji" | "translation">("translation");
  const [speed, setSpeed] = useState<number>(1.0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const current = tracks[currentTrackIndex] || tracks[0] || MOCK_TRACKS[0];

  // Playback timer simulation
  useEffect(() => {
    if (!playing || uiState !== "normal") return;
    const interval = setInterval(() => {
      setPosition((prev) => {
        if (prev >= current.duration) {
          if (repeatMode === "one") return 0;
          if (repeatMode === "all") {
            setCurrentTrackIndex((idx) => (idx + 1) % tracks.length);
            return 0;
          }
          setPlaying(false);
          return current.duration;
        }
        return prev + 1;
      });
    }, 1000 / speed);
    return () => clearInterval(interval);
  }, [playing, current?.duration, repeatMode, tracks.length, speed, uiState]);

  // Real-time Audio Spectrum Visualizer simulation on Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;
    const numBars = 32;
    const barWidth = canvas.width / numBars - 2;

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (let i = 0; i < numBars; i++) {
        const factor = playing && uiState === "normal"
          ? Math.sin(Date.now() / 140 + i * 0.4) * 0.4 + 0.6
          : 0.08;
        const randomSpike = playing && uiState === "normal"
          ? (Math.sin(Date.now() / 90 + i) + 1) * 0.2
          : 0;
        const barHeight = Math.max(3, (factor + randomSpike) * (canvas.height - 4));

        const x = i * (barWidth + 2);
        const y = canvas.height - barHeight;

        const gradient = ctx.createLinearGradient(0, y, 0, canvas.height);
        gradient.addColorStop(0, "#f07169");
        gradient.addColorStop(1, "#c2410c");

        ctx.fillStyle = gradient;
        ctx.fillRect(x, y, barWidth, barHeight);
      }

      animId = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, [playing, uiState]);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "KeyM") {
        setMuted((m) => !m);
      } else if (e.code === "KeyJ") {
        setPosition((p) => Math.max(0, p - 10));
      } else if (e.code === "KeyL") {
        setPosition((p) => Math.min(current.duration, p + 10));
      } else if (e.code === "KeyK") {
        setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [current?.duration]);

  function formatTime(seconds: number) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  }

  function handleReorder(fromIndex: number, direction: -1 | 1) {
    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= tracks.length) return;
    const copy = [...tracks];
    const [moved] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, moved);
    setTracks(copy);
    if (currentTrackIndex === fromIndex) {
      setCurrentTrackIndex(toIndex);
    } else if (currentTrackIndex === toIndex) {
      setCurrentTrackIndex(fromIndex);
    }
  }

  // Active lyric index based on current playback timestamp
  const activeLyricIndex = (current.lyrics || []).reduce((found, line, idx) => {
    return line.time <= position ? idx : found;
  }, 0);

  const filteredTracks = tracks.filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      t.title.toLowerCase().includes(q) ||
      t.artist.toLowerCase().includes(q) ||
      t.album.toLowerCase().includes(q)
    );
  });

  return (
    <div className="studio-root" data-theme="dark">
      <header className="studio-header">
        <div className="studio-brand-group">
          <div className="studio-logo-badge" title="WASAPI Exclusive Direct Mode">
            <Activity size={18} color="#f07169" />
          </div>
          <div>
            <div className="studio-brand-title">YTMusic Desktop Studio</div>
            <div className="studio-brand-subtitle">
              WASAPI Pro Engine · 32-bit Float · Build 2026.11
            </div>
          </div>
        </div>

        <div className="studio-search-container">
          <TextInput
            placeholder="Search audio tracks, masters, or albums (Press '/' to focus)..."
            leftSection={<Search size={16} />}
            rightSectionWidth={searchQuery ? 34 : 64}
            rightSection={
              searchQuery ? (
                <ActionIcon
                  size="xs"
                  variant="subtle"
                  color="gray"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search query"
                >
                  <X size={14} />
                </ActionIcon>
              ) : (
                <Kbd size="xs">Ctrl K</Kbd>
              )
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.currentTarget.value)}
            className="studio-search-input"
            aria-label="Search audio library"
          />
        </div>

        <div className="studio-header-telemetry">
          <div className="studio-badge-row">
            <span
              className={`studio-status-pill ${wasapiExclusive ? "active" : ""}`}
              onClick={() => setWasapiExclusive(!wasapiExclusive)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setWasapiExclusive(!wasapiExclusive)}
              aria-label="Toggle WASAPI audio engine mode"
            >
              <Zap size={13} />
              {wasapiExclusive ? "WASAPI EXCLUSIVE" : "SYSTEM MIXER"}
            </span>

            <span className="studio-status-pill info">
              <Headphones size={13} />
              {current?.sampleRate || "48,000 Hz"}
            </span>

            <span className="studio-status-pill success">
              <Disc size={13} />
              {current?.bitrate || "920 kbps"}
            </span>
          </div>
        </div>
      </header>

      <div className="studio-body">
        <section className="studio-deck-column">
          {uiState === "loading" ? (
            <div className="studio-state-card loading-state">
              <RefreshCw size={36} className="spin-icon" color="#f07169" />
              <h3 style={{ margin: "16px 0 6px 0", fontSize: "18px" }}>
                Initializing Audio Stream Buffer
              </h3>
              <p style={{ color: "var(--studio-muted)", fontSize: "13px", maxWidth: "420px" }}>
                Negotiating WASAPI endpoint, pre-allocating ring buffer frames, and fetching audio metadata from local cache...
              </p>
              <div className="studio-skeleton-row" />
              <div className="studio-skeleton-row short" />
            </div>
          ) : uiState === "error" ? (
            <div className="studio-state-card error-state">
              <AlertTriangle size={42} color="#ef4444" />
              <h3 style={{ margin: "14px 0 6px 0", fontSize: "18px", color: "#fca5a5" }}>
                Audio Pipeline Communication Fault
              </h3>
              <p style={{ color: "var(--studio-muted)", fontSize: "13.5px", maxWidth: "440px" }}>
                The audio endpoint was disconnected or the requested sample rate (96,000 Hz) was refused by the active audio driver.
              </p>
              <Group mt="md" gap="sm">
                <Button
                  variant="filled"
                  color="red"
                  size="sm"
                  leftSection={<RotateCcw size={16} />}
                  onClick={() => onStateChange && onStateChange("normal")}
                >
                  Retry Connection
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => setWasapiExclusive(false)}
                >
                  Fall back to Shared Mixer
                </Button>
              </Group>
            </div>
          ) : uiState === "empty" ? (
            <div className="studio-state-card empty-state">
              <ListMusic size={44} color="#64748b" />
              <h3 style={{ margin: "16px 0 6px 0", fontSize: "18px" }}>
                No Tracks in Current Session
              </h3>
              <p style={{ color: "var(--studio-muted)", fontSize: "13.5px", maxWidth: "420px" }}>
                Your playback queue and local playlist cache are currently empty. Load a catalog session or search for tracks to begin listening.
              </p>
              <Button
                variant="light"
                color="orange"
                mt="md"
                leftSection={<Play size={16} />}
                onClick={() => {
                  setTracks(MOCK_TRACKS);
                  if (onStateChange) onStateChange("normal");
                }}
              >
                Load Studio Demo Tracks
              </Button>
            </div>
          ) : (
            <>
              <div className="studio-master-card">
                <div className="studio-master-cover-wrap">
                  <img
                    src={current.coverUrl}
                    alt={`Cover art for ${current.title} by ${current.artist}`}
                    className="studio-master-cover"
                    width={180}
                    height={180}
                    style={{ aspectRatio: "1/1" }}
                    fetchPriority="high"
                  />
                  <div className="studio-cover-badge">
                    <Zap size={12} /> MASTER
                  </div>
                </div>

                <div className="studio-master-info">
                  <div className="studio-master-tag-row">
                    <span className="studio-codec-chip">{current.codec}</span>
                    <span className="studio-codec-chip">{current.format}</span>
                    <ActionIcon
                      variant="subtle"
                      color={likedMap[current.id] ? "red" : "gray"}
                      size="sm"
                      onClick={() => setLikedMap((p) => ({ ...p, [current.id]: !p[current.id] }))}
                      aria-label="Add to favorites"
                    >
                      <Heart size={16} fill={likedMap[current.id] ? "currentColor" : "none"} />
                    </ActionIcon>
                  </div>

                  <h1 className="studio-master-title">{current.title}</h1>
                  <div className="studio-master-artist">
                    <span>{current.artist}</span>
                    <span style={{ margin: "0 6px" }}>·</span>
                    <span style={{ color: "var(--studio-muted)" }}>{current.album} ({current.year})</span>
                  </div>

                  <div className="studio-visualizer-box">
                    <div className="studio-visualizer-header">
                      <span>SPECTRUM ANALYZER (FAST FOURIER TRANSFORM)</span>
                      <span>{playing ? "LIVE FEED" : "PAUSED"}</span>
                    </div>
                    <canvas
                      ref={canvasRef}
                      width={380}
                      height={54}
                      className="studio-canvas-element"
                      aria-label="Real time audio visualizer spectrum"
                    />
                  </div>
                </div>
              </div>

              <div className="studio-telemetry-grid">
                <div className="studio-telemetry-cell">
                  <span className="telemetry-label">Bitrate & Container</span>
                  <strong className="telemetry-value">{current.bitrate}</strong>
                  <span className="telemetry-sub">{current.codec}</span>
                </div>
                <div className="studio-telemetry-cell">
                  <span className="telemetry-label">Sample Rate & Depth</span>
                  <strong className="telemetry-value">{current.sampleRate}</strong>
                  <span className="telemetry-sub">{current.bitDepth}</span>
                </div>
                <div className="studio-telemetry-cell">
                  <span className="telemetry-label">Buffer Latency</span>
                  <strong className="telemetry-value">{MOCK_TELEMETRY.bufferLatencyMs} ms</strong>
                  <span className="telemetry-sub">{MOCK_TELEMETRY.bufferUnderruns} underruns</span>
                </div>
                <div className="studio-telemetry-cell">
                  <span className="telemetry-label">Loudness Calibration</span>
                  <strong className="telemetry-value">{current.replayGain}</strong>
                  <span className="telemetry-sub">ReplayGain Active</span>
                </div>
              </div>

              <div className="studio-lyrics-box">
                <div className="studio-lyrics-toolbar">
                  <div className="studio-lyrics-title">
                    <Mic2 size={16} color="#f07169" />
                    <span>Synchronized Lyrics Engine</span>
                  </div>
                  <Group gap="xs">
                    <Button
                      size="compact-xs"
                      variant={lyricLangMode === "original" ? "filled" : "default"}
                      color="dark"
                      onClick={() => setLyricLangMode("original")}
                      aria-label="Show original language lyrics"
                    >
                      Kanji / Original
                    </Button>
                    <Button
                      size="compact-xs"
                      variant={lyricLangMode === "romaji" ? "filled" : "default"}
                      color="dark"
                      onClick={() => setLyricLangMode("romaji")}
                      aria-label="Show romaji pronunciation"
                    >
                      Romaji
                    </Button>
                    <Button
                      size="compact-xs"
                      variant={lyricLangMode === "translation" ? "filled" : "default"}
                      color="dark"
                      onClick={() => setLyricLangMode("translation")}
                      aria-label="Show English translation"
                    >
                      Translation
                    </Button>
                  </Group>
                </div>

                <div className="studio-lyrics-scroll-body" tabIndex={0} aria-label="Lyrics transcript">
                  {current.lyrics.map((line, idx) => {
                    const isActive = idx === activeLyricIndex;
                    const textToDisplay =
                      lyricLangMode === "translation" && line.translation
                        ? line.translation
                        : lyricLangMode === "romaji" && line.romaji
                        ? line.romaji
                        : line.text;

                    return (
                      <div
                        key={idx}
                        className={`studio-lyric-line ${isActive ? "active" : ""}`}
                        onClick={() => setPosition(line.time)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === "Enter" && setPosition(line.time)}
                        aria-label={`Jump to ${line.text} at ${formatTime(line.time)}`}
                      >
                        <span className="lyric-timestamp">{formatTime(line.time)}</span>
                        <span className="lyric-text">{textToDisplay}</span>
                        {isActive && <span className="lyric-playing-dot" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </section>

        <aside className="studio-inspector-column">
          <div className="studio-inspector-header">
            <Group gap="xs">
              <Button
                size="compact-xs"
                variant={inspectorTab === "queue" ? "filled" : "subtle"}
                color="gray"
                onClick={() => setInspectorTab("queue")}
                leftSection={<ListMusic size={14} />}
              >
                Queue ({tracks.length})
              </Button>
              <Button
                size="compact-xs"
                variant={inspectorTab === "telemetry" ? "filled" : "subtle"}
                color="gray"
                onClick={() => setInspectorTab("telemetry")}
                leftSection={<Sliders size={14} />}
              >
                Audio DSP
              </Button>
              <Button
                size="compact-xs"
                variant={inspectorTab === "lyrics" ? "filled" : "subtle"}
                color="gray"
                onClick={() => setInspectorTab("lyrics")}
                leftSection={<Info size={14} />}
              >
                Master Credits
              </Button>
            </Group>
          </div>

          <div className="studio-inspector-body">
            {inspectorTab === "queue" && (
              <div className="studio-queue-list">
                <div className="studio-queue-tools">
                  <span className="studio-queue-meta">
                    {tracks.length} masters loaded · {formatTime(tracks.reduce((acc, t) => acc + t.duration, 0))} total
                  </span>
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    color="gray"
                    onClick={() => setTracks([...tracks].reverse())}
                  >
                    Invert Order
                  </Button>
                </div>

                <div className="studio-queue-items">
                  {tracks.map((t, idx) => {
                    const isCur = idx === currentTrackIndex;
                    return (
                      <div
                        key={t.id}
                        className={`studio-queue-row ${isCur ? "current-play" : ""}`}
                        onClick={() => {
                          setCurrentTrackIndex(idx);
                          setPosition(0);
                          setPlaying(true);
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            setCurrentTrackIndex(idx);
                            setPosition(0);
                            setPlaying(true);
                          }
                        }}
                      >
                        <div className="studio-queue-order-controls" onClick={(e) => e.stopPropagation()}>
                          <button
                            className="studio-reorder-btn"
                            disabled={idx === 0}
                            onClick={() => handleReorder(idx, -1)}
                            aria-label={`Move ${t.title} up in queue`}
                          >
                            <ArrowUp size={11} />
                          </button>
                          <span className="studio-queue-num">{idx + 1}</span>
                          <button
                            className="studio-reorder-btn"
                            disabled={idx === tracks.length - 1}
                            onClick={() => handleReorder(idx, 1)}
                            aria-label={`Move ${t.title} down in queue`}
                          >
                            <ArrowDown size={11} />
                          </button>
                        </div>

                        <img
                          src={t.coverUrl}
                          alt=""
                          className="studio-queue-thumb"
                          width={38}
                          height={38}
                          style={{ aspectRatio: "1/1" }}
                        />

                        <div className="studio-queue-text">
                          <strong className="queue-item-title">{t.title}</strong>
                          <span className="queue-item-artist">{t.artist}</span>
                        </div>

                        <div className="studio-queue-time">
                          {formatTime(t.duration)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {inspectorTab === "telemetry" && (
              <div className="studio-dsp-panel">
                <h4 style={{ margin: "0 0 12px 0", fontSize: "14px", fontWeight: 700 }}>
                  WASAPI Direct Audio Output
                </h4>
                <div className="studio-spec-row">
                  <span className="spec-key">Output Endpoint</span>
                  <span className="spec-val">Realtek High Definition Audio (WASAPI Direct)</span>
                </div>
                <div className="studio-spec-row">
                  <span className="spec-key">Engine Mode</span>
                  <span className="spec-val">{wasapiExclusive ? "Exclusive Event-Driven" : "Shared System Audio"}</span>
                </div>
                <div className="studio-spec-row">
                  <span className="spec-key">Disk Cache Usage</span>
                  <span className="spec-val">{MOCK_TELEMETRY.diskCacheUsedMb} MB / {MOCK_TELEMETRY.diskCacheMaxMb} MB ({MOCK_TELEMETRY.cacheHitRatio} hits)</span>
                </div>
                <div className="studio-spec-row">
                  <span className="spec-key">Last.fm Scrobbler</span>
                  <span className="spec-val" style={{ color: "#22c55e" }}>{MOCK_TELEMETRY.lastfmScrobbleStatus}</span>
                </div>
                <div className="studio-spec-row">
                  <span className="spec-key">ListenBrainz Scrobbler</span>
                  <span className="spec-val" style={{ color: "#22c55e" }}>{MOCK_TELEMETRY.listenBrainzStatus}</span>
                </div>

                <div style={{ marginTop: "18px" }}>
                  <Text size="xs" fw={700} c="dimmed" mb={8}>
                    PLAYBACK SPEED SIMULATOR
                  </Text>
                  <Group gap="xs">
                    {[0.75, 1.0, 1.25, 1.5].map((s) => (
                      <Button
                        key={s}
                        size="compact-xs"
                        variant={speed === s ? "filled" : "default"}
                        color="dark"
                        onClick={() => setSpeed(s)}
                      >
                        {s}x
                      </Button>
                    ))}
                  </Group>
                </div>
              </div>
            )}

            {inspectorTab === "lyrics" && (
              <div className="studio-credits-panel">
                <h4 style={{ margin: "0 0 12px 0", fontSize: "14px", fontWeight: 700 }}>
                  Master Recording Credits
                </h4>

                <div className="studio-credit-group">
                  <span className="credit-label">PRODUCERS</span>
                  <p className="credit-text">{current.credits.producers.join(", ")}</p>
                </div>

                <div className="studio-credit-group">
                  <span className="credit-label">SONGWRITERS</span>
                  <p className="credit-text">{current.credits.writers.join(", ")}</p>
                </div>

                <div className="studio-credit-group">
                  <span className="credit-label">MIXING & MASTERING</span>
                  <p className="credit-text">{current.credits.mixing}</p>
                </div>

                <div className="studio-credit-group">
                  <span className="credit-label">ARTIST BIOGRAPHY</span>
                  <p className="credit-text" style={{ lineHeight: 1.5 }}>
                    {current.artistInfo.bio}
                  </p>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      <footer className="studio-transport-footer">
        <div className="studio-footer-left">
          <img
            src={current.coverUrl}
            alt=""
            className="studio-footer-thumb"
            width={48}
            height={48}
            style={{ aspectRatio: "1/1" }}
          />
          <div className="studio-footer-meta">
            <span className="studio-footer-title">{current.title}</span>
            <span className="studio-footer-artist">{current.artist}</span>
          </div>
        </div>

        <div className="studio-footer-center">
          <div className="studio-transport-btns">
            <ActionIcon
              variant="subtle"
              color={shuffle ? "orange" : "gray"}
              size="md"
              onClick={() => setShuffle(!shuffle)}
              aria-label="Toggle shuffle playback"
            >
              <Shuffle size={16} />
            </ActionIcon>

            <ActionIcon
              variant="subtle"
              color="gray"
              size="md"
              onClick={() => {
                setCurrentTrackIndex((idx) => (idx - 1 + tracks.length) % tracks.length);
                setPosition(0);
              }}
              aria-label="Previous track"
            >
              <Play size={16} style={{ transform: "rotate(180deg)" }} />
            </ActionIcon>

            <button
              className="studio-main-play-btn"
              onClick={() => setPlaying(!playing)}
              aria-label={playing ? "Pause playback" : "Start playback"}
            >
              {playing ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: "2px" }} />}
            </button>

            <ActionIcon
              variant="subtle"
              color="gray"
              size="md"
              onClick={() => {
                setCurrentTrackIndex((idx) => (idx + 1) % tracks.length);
                setPosition(0);
              }}
              aria-label="Next track"
            >
              <Play size={16} />
            </ActionIcon>

            <ActionIcon
              variant="subtle"
              color={repeatMode !== "off" ? "orange" : "gray"}
              size="md"
              onClick={() =>
                setRepeatMode((m) => (m === "off" ? "all" : m === "all" ? "one" : "off"))
              }
              aria-label={`Cycle repeat mode, currently ${repeatMode}`}
            >
              {repeatMode === "one" ? <Repeat1 size={16} /> : <Repeat size={16} />}
            </ActionIcon>
          </div>

          <div className="studio-scrub-row">
            <span className="studio-scrub-time">{formatTime(position)}</span>
            <Slider
              value={position}
              min={0}
              max={current.duration}
              onChange={setPosition}
              size="xs"
              color="orange"
              className="studio-timeline-slider"
              label={formatTime}
              aria-label="Seek track position"
            />
            <span className="studio-scrub-time">{formatTime(current.duration)}</span>
          </div>
        </div>

        <div className="studio-footer-right">
          <div className="studio-hud-shortcuts">
            <Kbd size="xs">Space</Kbd>
            <span style={{ fontSize: "11px", color: "var(--studio-muted)" }}>Play</span>
            <Kbd size="xs">J/L</Kbd>
            <span style={{ fontSize: "11px", color: "var(--studio-muted)" }}>±10s</span>
            <Kbd size="xs">M</Kbd>
            <span style={{ fontSize: "11px", color: "var(--studio-muted)" }}>Mute</span>
          </div>

          <div className="studio-volume-group">
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              onClick={() => setMuted(!muted)}
              aria-label={muted ? "Unmute audio" : "Mute audio"}
            >
              {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </ActionIcon>
            <Slider
              value={muted ? 0 : volume * 100}
              min={0}
              max={100}
              onChange={(v) => {
                setVolume(v / 100);
                setMuted(false);
              }}
              size="xs"
              color="gray"
              w={74}
              label={(v) => `${v}%`}
              aria-label="Volume slider"
            />
          </div>
        </div>
      </footer>
    </div>
  );
}
