import React, { useEffect, useRef, useState } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Kbd,
  Slider,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  AlertCircle,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Heart,
  Maximize2,
  Minimize2,
  Moon,
  Music,
  Pause,
  Pin,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  MOCK_TRACKS,
  MOCK_SHELVES,
  MOCK_PINS,
  type MockTrack,
  type MockShelf,
  type MockPin,
} from "./mockData";

interface EditorialZenMockProps {
  uiState?: "normal" | "empty" | "loading" | "error";
  onStateChange?: (state: "normal" | "empty" | "loading" | "error") => void;
}

export default function EditorialZenMock({
  uiState = "normal",
  onStateChange,
}: EditorialZenMockProps) {
  const [currentTrackIndex, setCurrentTrackIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [position, setPosition] = useState(14);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({ "track-1": true });
  const [searchQuery, setSearchQuery] = useState("");
  const [repeatMode, setRepeatMode] = useState<"off" | "all" | "one">("off");
  const [shuffle, setShuffle] = useState(false);

  const current = MOCK_TRACKS[currentTrackIndex] || MOCK_TRACKS[0];

  // Playback timer
  useEffect(() => {
    if (!playing || uiState !== "normal") return;
    const interval = setInterval(() => {
      setPosition((p) => {
        if (p >= current.duration) {
          if (repeatMode === "one") return 0;
          if (repeatMode === "all") {
            setCurrentTrackIndex((i) => (i + 1) % MOCK_TRACKS.length);
            return 0;
          }
          setPlaying(false);
          return current.duration;
        }
        return p + 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [playing, current?.duration, repeatMode, uiState]);

  // Keyboard shortcut listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.code === "Space" || e.code === "KeyK") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === "KeyM") {
        setMuted((m) => !m);
      } else if (e.code === "KeyJ") {
        setPosition((p) => Math.max(0, p - 10));
      } else if (e.code === "KeyL") {
        setPosition((p) => Math.min(current.duration, p + 10));
      } else if (e.code === "KeyZ") {
        setZenMode((z) => !z);
      } else if (e.code === "Escape" && zenMode) {
        setZenMode(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [zenMode, current?.duration]);

  function formatTime(seconds: number) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  }

  // Active lyric index for Zen focus view
  const activeLyricIndex = (current.lyrics || []).reduce((found, line, idx) => {
    return line.time <= position ? idx : found;
  }, 0);

  return (
    <div className={`editorial-root ${zenMode ? "zen-active" : ""}`}>
      <header className="editorial-header">
        <div className="editorial-nav-left">
          <div className="editorial-wordmark">
            <span className="editorial-brand-text">Curation</span>
            <span className="editorial-brand-sub">Issue 04 / 2026</span>
          </div>

          <div className="editorial-pins-bar" role="toolbar" aria-label="Pinned favorites">
            <span className="editorial-pins-label">
              <Pin size={12} /> Pinned:
            </span>
            {MOCK_PINS.map((pin) => (
              <button
                key={pin.id}
                className="editorial-pin-chip"
                onClick={() => {
                  const matchIdx = MOCK_TRACKS.findIndex(
                    (t) => t.artist.includes(pin.name) || t.title.includes(pin.name)
                  );
                  if (matchIdx >= 0) {
                    setCurrentTrackIndex(matchIdx);
                    setPosition(0);
                    setPlaying(true);
                  }
                }}
                aria-label={`Jump to pinned ${pin.type}: ${pin.name}`}
              >
                <img
                  src={pin.imageUrl}
                  alt=""
                  className="editorial-pin-thumb"
                  width={18}
                  height={18}
                />
                <span>{pin.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="editorial-nav-right">
          <div className="editorial-search-wrap">
            <TextInput
              placeholder="Filter catalog..."
              leftSection={<Search size={15} />}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.currentTarget.value)}
              className="editorial-search-input"
              size="xs"
              aria-label="Filter catalog songs"
            />
          </div>

          <Tooltip label={zenMode ? "Exit Zen Mode (Esc)" : "Enter Zen Focus Mode (Z)"}>
            <button
              className={`editorial-zen-toggle-btn ${zenMode ? "active" : ""}`}
              onClick={() => setZenMode(!zenMode)}
              aria-label="Toggle Zen Focus Mode"
            >
              {zenMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              <span>{zenMode ? "Exit Zen" : "Zen Focus"}</span>
            </button>
          </Tooltip>
        </div>
      </header>

      <main className="editorial-main-content">
        {uiState === "loading" ? (
          <div className="editorial-state-box loading">
            <RefreshCw size={36} className="spin-icon" color="#e07a5f" />
            <h2 className="editorial-state-title">Refreshing Editorial Shelves</h2>
            <p className="editorial-state-desc">
              Curating high-resolution catalog selections and pre-buffering lossless audio streams.
            </p>
            <div className="editorial-skeleton-grid">
              <div className="editorial-skeleton-card large" />
              <div className="editorial-skeleton-card" />
              <div className="editorial-skeleton-card" />
            </div>
          </div>
        ) : uiState === "error" ? (
          <div className="editorial-state-box error">
            <AlertCircle size={40} color="#e11d48" />
            <h2 className="editorial-state-title">Editorial Feed Temporarily Unavailable</h2>
            <p className="editorial-state-desc">
              Unable to reach the YouTube Music account sync endpoint. Your local cached queue remains intact.
            </p>
            <Button
              variant="filled"
              color="dark"
              mt="md"
              leftSection={<RotateCcw size={15} />}
              onClick={() => onStateChange && onStateChange("normal")}
            >
              Reload Curated Catalog
            </Button>
          </div>
        ) : uiState === "empty" ? (
          <div className="editorial-state-box empty">
            <Music size={44} color="#94a3b8" />
            <h2 className="editorial-state-title">No Curated Shelves Found</h2>
            <p className="editorial-state-desc">
              Your library does not have pinned items or recent listening history yet. Start exploring by playing any featured album.
            </p>
            <Button
              variant="default"
              mt="md"
              leftSection={<Play size={15} />}
              onClick={() => onStateChange && onStateChange("normal")}
            >
              Load Featured Catalog
            </Button>
          </div>
        ) : (
          <>
            <section className="editorial-hero-feature">
              <div className="editorial-hero-media">
                <img
                  src={current.coverUrl}
                  alt={`Album artwork for ${current.album}`}
                  className="editorial-hero-img"
                  width={220}
                  height={220}
                  style={{ aspectRatio: "1/1" }}
                  fetchPriority="high"
                />
                <button
                  className="editorial-hero-play-fab"
                  onClick={() => setPlaying(!playing)}
                  aria-label={playing ? "Pause featured album" : "Play featured album"}
                >
                  {playing ? <Pause size={22} /> : <Play size={22} style={{ marginLeft: "2px" }} />}
                </button>
              </div>

              <div className="editorial-hero-editorial">
                <div className="editorial-hero-kicker">FEATURED RECORDING · {current.year}</div>
                <h1 className="editorial-hero-title">{current.title}</h1>
                <h2 className="editorial-hero-artist">{current.artist}</h2>
                <p className="editorial-hero-essay">
                  {current.artistInfo.bio} An intricate balance of analog synthesis, clean room master tape acoustics, and direct digital rendering.
                </p>

                <div className="editorial-hero-footer">
                  <div className="editorial-format-badge">
                    <Disc3 size={14} color="#e07a5f" />
                    <span>{current.audioQuality}</span>
                  </div>

                  <Group gap="xs">
                    <Button
                      size="sm"
                      variant="filled"
                      color="dark"
                      onClick={() => setPlaying(!playing)}
                      leftSection={playing ? <Pause size={15} /> : <Play size={15} />}
                    >
                      {playing ? "Pause Stream" : "Listen Now"}
                    </Button>
                    <ActionIcon
                      variant="default"
                      size="lg"
                      onClick={() => setLikedMap((p) => ({ ...p, [current.id]: !p[current.id] }))}
                      aria-label="Add to favorites"
                    >
                      <Heart size={18} fill={likedMap[current.id] ? "#e11d48" : "none"} color={likedMap[current.id] ? "#e11d48" : "currentColor"} />
                    </ActionIcon>
                  </Group>
                </div>
              </div>
            </section>

            {/* CURATED SHELVES (CAROUSELS WITH ARROW NAVIGATION) */}
            {MOCK_SHELVES.map((shelf) => (
              <section key={shelf.id} className="editorial-shelf-section">
                <div className="editorial-shelf-header">
                  <div>
                    <h3 className="editorial-shelf-title">{shelf.title}</h3>
                    <p className="editorial-shelf-subtitle">{shelf.subtitle}</p>
                  </div>
                </div>

                <div className="editorial-shelf-row" tabIndex={0} aria-label={`${shelf.title} shelf carousel`}>
                  {shelf.tracks.map((t, idx) => {
                    const isCur = t.id === current.id;
                    return (
                      <article
                        key={`${shelf.id}-${t.id}-${idx}`}
                        className={`editorial-card ${isCur ? "active-track" : ""}`}
                        onClick={() => {
                          const originalIdx = MOCK_TRACKS.findIndex((item) => item.id === t.id);
                          if (originalIdx >= 0) {
                            setCurrentTrackIndex(originalIdx);
                            setPosition(0);
                            setPlaying(true);
                          }
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            const originalIdx = MOCK_TRACKS.findIndex((item) => item.id === t.id);
                            if (originalIdx >= 0) {
                              setCurrentTrackIndex(originalIdx);
                              setPosition(0);
                              setPlaying(true);
                            }
                          }
                        }}
                      >
                        <div className="editorial-card-art-wrap">
                          <img
                            src={t.coverUrl}
                            alt={`Artwork for ${t.title}`}
                            className="editorial-card-art"
                            width={172}
                            height={172}
                            style={{ aspectRatio: "1/1" }}
                          />
                          <div className="editorial-card-hover-overlay">
                            <ActionIcon radius="xl" size="lg" color="white" c="dark">
                              {isCur && playing ? <Pause size={18} /> : <Play size={18} />}
                            </ActionIcon>
                          </div>
                        </div>

                        <div className="editorial-card-meta">
                          <strong className="editorial-card-title">{t.title}</strong>
                          <span className="editorial-card-artist">{t.artist}</span>
                          <span className="editorial-card-quality">{t.audioQuality.split(" ")[0]} Lossless</span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </>
        )}
      </main>

      {!zenMode && (
        <aside className="editorial-floating-island" aria-label="Acoustic dock player">
          <div className="editorial-island-left">
            <img
              src={current.coverUrl}
              alt=""
              className="editorial-island-thumb"
              width={46}
              height={46}
              style={{ aspectRatio: "1/1" }}
            />
            <div className="editorial-island-titles">
              <strong className="editorial-island-trackname">{current.title}</strong>
              <span className="editorial-island-artistname">{current.artist}</span>
            </div>
            <ActionIcon
              variant="subtle"
              color={likedMap[current.id] ? "red" : "gray"}
              size="sm"
              onClick={() => setLikedMap((p) => ({ ...p, [current.id]: !p[current.id] }))}
              aria-label="Toggle favorite"
            >
              <Heart size={16} fill={likedMap[current.id] ? "currentColor" : "none"} />
            </ActionIcon>
          </div>

          {/* Controls & Scrubber */}
          <div className="editorial-island-center">
            <div className="editorial-island-controls">
              <ActionIcon
                variant="subtle"
                color={shuffle ? "orange" : "gray"}
                size="sm"
                onClick={() => setShuffle(!shuffle)}
                aria-label="Toggle shuffle"
              >
                <Shuffle size={14} />
              </ActionIcon>

              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                onClick={() => {
                  setCurrentTrackIndex((i) => (i - 1 + MOCK_TRACKS.length) % MOCK_TRACKS.length);
                  setPosition(0);
                }}
                aria-label="Previous track"
              >
                <Play size={15} style={{ transform: "rotate(180deg)" }} />
              </ActionIcon>

              <button
                className="editorial-island-play-btn"
                onClick={() => setPlaying(!playing)}
                aria-label={playing ? "Pause" : "Play"}
              >
                {playing ? <Pause size={17} /> : <Play size={17} style={{ marginLeft: "2px" }} />}
              </button>

              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                onClick={() => {
                  setCurrentTrackIndex((i) => (i + 1) % MOCK_TRACKS.length);
                  setPosition(0);
                }}
                aria-label="Next track"
              >
                <Play size={15} />
              </ActionIcon>

              <ActionIcon
                variant="subtle"
                color={repeatMode !== "off" ? "orange" : "gray"}
                size="sm"
                onClick={() =>
                  setRepeatMode((m) => (m === "off" ? "all" : m === "all" ? "one" : "off"))
                }
                aria-label="Toggle repeat"
              >
                {repeatMode === "one" ? <Repeat1 size={14} /> : <Repeat size={14} />}
              </ActionIcon>
            </div>

            <div className="editorial-island-scrub-row">
              <span className="editorial-island-time">{formatTime(position)}</span>
              <Slider
                value={position}
                min={0}
                max={current.duration}
                onChange={setPosition}
                size="xs"
                color="orange"
                className="editorial-island-slider"
                label={formatTime}
                aria-label="Seek playback"
              />
              <span className="editorial-island-time">{formatTime(current.duration)}</span>
            </div>
          </div>

          <div className="editorial-island-right">
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              onClick={() => setMuted(!muted)}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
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
              w={68}
              label={(v) => `${v}%`}
              aria-label="Volume slider"
            />
            <Tooltip label="Zen Focus Mode (Z)">
              <ActionIcon
                variant="light"
                color="dark"
                size="md"
                onClick={() => setZenMode(true)}
                aria-label="Open Zen Focus Mode"
              >
                <Maximize2 size={15} />
              </ActionIcon>
            </Tooltip>
          </div>
        </aside>
      )}

      {zenMode && (
        <section className="editorial-zen-overlay" aria-label="Zen focus overlay">
          <button
            className="editorial-zen-close-btn"
            onClick={() => setZenMode(false)}
            aria-label="Close Zen Mode (Escape)"
          >
            <X size={20} />
            <Kbd size="xs" style={{ marginLeft: "6px" }}>Esc</Kbd>
          </button>

          <div className="editorial-zen-container">
            <div className="editorial-zen-art-side">
              <img
                src={current.coverUrl}
                alt=""
                className="editorial-zen-cover"
                width={360}
                height={360}
                style={{ aspectRatio: "1/1" }}
              />
              <div className="editorial-zen-meta">
                <h1 className="editorial-zen-title">{current.title}</h1>
                <h2 className="editorial-zen-artist">{current.artist}</h2>
                <span className="editorial-zen-album">{current.album} · {current.year}</span>
              </div>
            </div>

            <div className="editorial-zen-lyrics-side">
              <div className="editorial-zen-lyrics-header">
                KINETIC LYRIC FLOW · {formatTime(position)}
              </div>
              <div className="editorial-zen-lyrics-scroll" tabIndex={0} aria-label="Kinetic lyrics">
                {current.lyrics.map((line, idx) => {
                  const isActive = idx === activeLyricIndex;
                  return (
                    <p
                      key={idx}
                      className={`editorial-zen-line ${isActive ? "active" : ""}`}
                      onClick={() => setPosition(line.time)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => e.key === "Enter" && setPosition(line.time)}
                    >
                      {line.translation ? line.translation : line.text}
                    </p>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
