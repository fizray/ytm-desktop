import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { GaplessStream } from "./GaplessStream";
import { api } from "./api";
import {
  nativeAudioControl,
  nativeAudioStatus,
  seekNativeAudio,
  setNativeAudioVolume,
  startNativeAudio,
} from "./NativeAudio";
import { PlaylistEditor } from "./PlaylistEditor";
import type { PlaylistAction } from "./PlaylistEditor";
import { t } from "./i18n";
import type { Period } from "./Replay";
import { ramp, type Fade } from "./Crossfade";
import {
  addQueue,
  moveQueue,
  nextQueueIndex,
  removeQueue,
  replaceQueue,
  selectRecommendations,
  shuffleUpcoming,
} from "./queue";
import { defaultFeatures, defaults } from "./types";
import type {
  ArtworkResult,
  Features,
  Item,
  ListeningEvent,
  NativeAudioStatus,
  Page,
  PlayerState,
  Shelf,
  Status,
  StreamInfo,
} from "./types";
import { playbackClock } from "./state/playbackClock";
import { Alert, toast } from "./ui";
import { resolveImageSrc, upgradeArtworkUrl } from "./components/Cover";
import { Sidebar, type NavView } from "./components/Sidebar";
import { Titlebar } from "./components/Titlebar";
import { Topbar } from "./components/Topbar";
import { installFramelessResize } from "./windowChrome";
import { CatalogContent } from "./components/CatalogContent";
import { PlayerDock } from "./components/PlayerDock";
import { FullPlayerView, type FullPlayerTab } from "./components/FullPlayerView";
import { TrackMenu } from "./components/TrackMenu";
import { GoogleLoginModal } from "./components/GoogleLoginModal";
import { PlaylistPickerModal } from "./components/PlaylistPickerModal";

export { Cover } from "./components/Cover";

const SettingsModal = lazy(() => import("./components/SettingsModal"));
const ReplayModal = lazy(() => import("./components/ReplayModal"));

const initialView: NavView = { type: "home", title: "Home", id: "FEmusic_home" };

const fail = (error: unknown): void => {
  toast.show({
    title: "Belum berhasil",
    message: error instanceof Error ? error.message : "Coba lagi sebentar.",
    tone: "danger",
  });
};

const crossfadeRuntimeAvailable = true;
const isMusicVideo = (item: Item) =>
  /MUSIC_VIDEO_TYPE_(OMV|UGC)|official.?video|user.?generated.?video/i.test(
    item.musicVideoType || "",
  );

function appendCatalogItems(existing: Item[], incoming: Item[]) {
  const key = (item: Item) => `${item.kind}:${item.id}:${item.setVideoId}`;
  const seen = new Set(existing.filter((item) => item.setVideoId).map(key));
  return [
    ...existing,
    ...incoming.filter((item) => {
      if (!item.setVideoId) return true;
      const identity = key(item);
      if (seen.has(identity)) return false;
      seen.add(identity);
      return true;
    }),
  ];
}

export default function App() {
  const [state, setState] = useState<PlayerState>(defaults);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [view, setView] = useState<NavView>(initialView);
  const [back, setBack] = useState<NavView[]>([]);
  const [forward, setForward] = useState<NavView[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  const catalogRequest = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [search, setSearch] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [replayEvents, setReplayEvents] = useState<ListeningEvent[]>([]);
  const [replayPeriod, setReplayPeriod] = useState<Period>("month");
  const [sortBy, setSortBy] = useState("title");
  const [layout, setLayout] = useState("list");
  const searchSuggestionGeneration = useRef(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [reload, setReload] = useState(0);
  const [settings, setSettings] = useState(false);
  const [replayOpen, setReplayOpen] = useState(false);
  const [fullPlayerTab, setFullPlayerTab] = useState<FullPlayerTab>("next");
  const [playlistAction, setPlaylistAction] = useState<PlaylistAction | null>(null);
  const [focusedFull, setFocusedFull] = useState(false);
  const [windowMaximized, setWindowMaximized] = useState(false);
  const windowMaximizedRef = useRef(false);
  windowMaximizedRef.current = windowMaximized;
  const [mainScrolled, setMainScrolled] = useState(false);
  const mainContentRef = useRef<HTMLElement | null>(null);
  const [features, setFeatures] = useState<Features>(defaultFeatures);
  const [artworkResult, setArtworkResult] = useState<ArtworkResult | null>(null);
  const [trackMeta, setTrackMeta] = useState<Record<string, Partial<Item>>>({});
  const trackMetaFetched = useRef(new Set<string>());

  const [accountSwitching, setAccountSwitching] = useState(false);
  const [accountGeneration, setAccountGeneration] = useState(0);
  const canEditAccount =
    !!status?.google.connected && !status?.google.expired && !accountSwitching;
  const [albumSaved, setAlbumSaved] = useState<Record<string, boolean>>({});
  const albumAccount = `${accountGeneration}:${status?.google.name || ""}:${canEditAccount}`;
  const albumAccountRef = useRef(albumAccount);
  albumAccountRef.current = albumAccount;
  useEffect(() => setAlbumSaved({}), [albumAccount]);
  useEffect(() => {
    if (!page) return;
    setAlbumSaved((previous) => {
      const next = { ...previous };
      for (const item of page.items) {
        if (item.kind === "album" && typeof item.librarySaved === "boolean") {
          delete next[item.id];
        }
      }
      return next;
    });
  }, [page]);
  useEffect(
    () => setPlaylistAction(null),
    [accountGeneration, status?.google.name],
  );

  const [login, setLogin] = useState(false);
  const [loginStarted, setLoginStarted] = useState(false);
  const [busy, setBusy] = useState("");
  const [playlistTarget, setPlaylistTarget] = useState<Item | null>(null);
  const [playlistID, setPlaylistID] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<Item[]>([]);
  const [libraryTab, setLibraryTab] = useState("playlists");

  const [playing, setPlaying] = useState(false);
  const [nativeMode, setNativeMode] = useState(
    () => localStorage.getItem("ytmusic.native-exclusive") === "true",
  );
  const [nativeStatus, setNativeStatus] = useState<NativeAudioStatus | null>(
    null,
  );
  const [resolving, setResolving] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [activeSlot, setActiveSlot] = useState(0);
  const [preloadedID, setPreloadedID] = useState("");
  const [stream, setStream] = useState<StreamInfo | null>(null);
  const [playError, setPlayError] = useState("");
  const [nonce, setNonce] = useState(0);
  const [likes, setLikes] = useState<Record<string, boolean>>({});
  const likeRevision = useRef(0);
  const likeLookupGeneration = useRef(0);
  const [online, setOnline] = useState(navigator.onLine);
  const [serviceWarning, setServiceWarning] = useState("");

  const audio = useRef<HTMLAudioElement>(null);
  const slots = useRef<Array<HTMLAudioElement | null>>([null, null]);
  const activeSlotRef = useRef(0);
  const preloaded = useRef<{
    id: string;
    quality: string;
    info: StreamInfo;
    slot: number;
    created: number;
  } | null>(null);
  const preloadAbort = useRef<AbortController | null>(null);
  const gapless = useRef<GaplessStream | null>(null);
  const gaplessHandoff = useRef(false);
  const fade = useRef<Fade | null>(null);
  const crossfadePending = useRef("");
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const radioRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const radioGeneration = useRef(0);
  const failedAttempt = useRef(-1);
  const latest = useRef(state);
  latest.current = state;
  const statusRef = useRef(status);
  statusRef.current = status;
  const positionRef = useRef(0);
  const durationRef = useRef(0);
  const resumePosition = useRef(0);
  const intent = useRef(false);
  const [playbackRequested, setPlaybackRequested] = useState(false);
  const mediaActions = useRef<
    Partial<Record<MediaSessionAction, MediaSessionActionHandler>>
  >({});

  function syncClockPosition(value: number) {
    positionRef.current = value;
    playbackClock.setPosition(value);
  }
  function syncClockDuration(value: number) {
    durationRef.current = value;
    playbackClock.setDuration(value);
  }
  function requestPlayback(value: boolean) {
    intent.current = value;
    setPlaybackRequested(value);
  }

  const sourceID = useRef("");
  const playID = useRef("");
  const endReport = useRef(Promise.resolve());
  const generation = useRef(0);
  const retry = useRef(0);
  const consecutiveFailures = useRef(0);
  const sessionSeen = useRef(new Set<string>());
  const saveChain = useRef(Promise.resolve());
  const nativeMediaChain = useRef(Promise.resolve());
  const googleFinishing = useRef(false);
  const googleOpening = useRef(false);
  const loginOpen = useRef(login);
  loginOpen.current = login;
  const current = state.queue[state.index];
  const currentMeta = current ? trackMeta[current.id] : undefined;
  const currentDisplay: Item | undefined = current
    ? {
        ...current,
        artist: current.artist || currentMeta?.artist || "",
        artistBrowseId: current.artistBrowseId || currentMeta?.artistBrowseId,
        album: current.album || currentMeta?.album,
        albumBrowseId: current.albumBrowseId || currentMeta?.albumBrowseId,
        year: current.year || currentMeta?.year,
        releaseDate: current.releaseDate || currentMeta?.releaseDate,
      }
    : undefined;
  const following = state.queue[nextQueueIndex(state, true)];
  const audioPrepared = useRef(new Set<string>());
  const [audioPreparationRevision, setAudioPreparationRevision] = useState(0);
  const preparationKey = (item: Item) => `${accountGeneration}:${item.id}`;
  const needsAudioPreparation = (item?: Item) =>
    !!item &&
    features.musicOnly &&
    isMusicVideo(item) &&
    !audioPrepared.current.has(preparationKey(item));
  const currentLiked = current
    ? (likes[current.id] ?? current.liked ?? false)
    : false;
  const currentRef = useRef(current);
  currentRef.current = current;
  const nativeModeRef = useRef(nativeMode);
  nativeModeRef.current = nativeMode;
  const nativeStatusRef = useRef(nativeStatus);
  nativeStatusRef.current = nativeStatus;
  const nativeHandoff = useRef(false);
  const preparationPause = useRef<Promise<unknown>>(Promise.resolve());
  const nativeEndedTrack = useRef("");
  const nativeStartPending = useRef<Promise<NativeAudioStatus> | null>(null);

  function updateNativeStatus(value: NativeAudioStatus | null) {
    nativeStatusRef.current = value;
    setNativeStatus(value);
  }
  async function stopNativeSession() {
    await nativeStartPending.current?.catch(() => {});
    return nativeAudioControl("stop");
  }

  function playbackPosition() {
    if (nativeModeRef.current)
      return nativeStatusRef.current?.position ?? positionRef.current;
    if (gapless.current) return gapless.current.position();
    if (audio.current && audio.current.readyState >= 1)
      return audio.current.currentTime;
    return positionRef.current;
  }
  function playbackDuration() {
    if (nativeModeRef.current)
      return (
        nativeStatusRef.current?.duration ??
        durationRef.current ??
        currentRef.current?.duration ??
        0
      );
    return (
      gapless.current?.duration() ??
      audio.current?.duration ??
      currentRef.current?.duration ??
      0
    );
  }
  function bufferedAheadSeconds(): number {
    const media = audio.current;
    if (!media || !media.buffered.length) return 0;
    const now = media.currentTime;
    for (let i = 0; i < media.buffered.length; i++) {
      if (media.buffered.start(i) <= now && now <= media.buffered.end(i)) {
        return Math.max(0, media.buffered.end(i) - now);
      }
    }
    return 0;
  }

  function seekPlayback(value: number) {
    if (nativeModeRef.current) {
      void seekNativeAudio(value).then(updateNativeStatus).catch(fail);
      return;
    }
    if (gapless.current) {
      if (!gapless.current.seek(value)) fallbackStream("unbuffered-seek", value);
    } else if (audio.current) {
      audio.current.currentTime = value;
    }
  }
  function releaseGapless() {
    gapless.current?.destroy();
    gapless.current = null;
    gaplessHandoff.current = false;
  }
  function cancelFade() {
    const f = fade.current;
    if (!f) return;
    f.cancel();
    f.from.volume = latest.current.volume;
    f.to.pause();
    f.to.volume = latest.current.volume;
    fade.current = null;
  }
  function startCrossfade() {
    const p = preloaded.current;
    const crossfadeDuration = features.crossfadeSeconds;
    if (
      nativeModeRef.current ||
      !intent.current ||
      !crossfadeDuration ||
      !p ||
      p.id !== following?.id ||
      p.quality !== state.quality
    )
      return false;
    if (fade.current) return true;
    const from = audio.current;
    const to = slots.current[p.slot];
    if (
      !from ||
      !to ||
      to.readyState < 3 ||
      !Number.isFinite(from.duration) ||
      from.duration - from.currentTime > crossfadeDuration + 0.15
    )
      return false;
    const remaining = Math.max(50, (from.duration - from.currentTime) * 1000);
    to.currentTime = 0;
    to.volume = 0;
    const generationAtStart = generation.current;
    const f: Fade = {
      from,
      to,
      started: performance.now(),
      duration: Math.min(crossfadeDuration * 1000, remaining),
      fromVolume: latest.current.volume,
      toVolume: latest.current.volume,
      cancel: () => {},
    };
    let frame = 0;
    const step = (now: number) => {
      if (
        fade.current !== f ||
        generationAtStart !== generation.current ||
        !intent.current
      )
        return;
      if (ramp(f, now)) {
        fade.current = null;
        const endedID = playID.current;
        const endedPosition = from.currentTime;
        if (endedID && endedID !== "starting") {
          endReport.current = api("playback/tick", {
            id: endedID,
            position: endedPosition,
            playing: false,
          })
            .then(() => {})
            .catch(() => {});
        }
        audio.current = to;
        from.pause();
        from.volume = latest.current.volume;
        to.volume = latest.current.volume;
        activeSlotRef.current = p.slot;
        setActiveSlot(p.slot);
        sourceID.current = p.id;
        playID.current = "";
        crossfadePending.current = p.id;
        preloaded.current = null;
        setPreloadedID("");
        setStream(p.info);
        syncClockDuration(p.info.duration);
        setState((s) => ({
          ...s,
          index: nextQueueIndex(s, true),
          position: 0,
        }));
        syncClockPosition(0);
        return;
      }
      frame = requestAnimationFrame(step);
    };
    f.cancel = () => cancelAnimationFrame(frame);
    fade.current = f;
    void to
      .play()
      .then(() => {
        if (
          (fade.current !== f ||
            !intent.current ||
            generationAtStart !== generation.current) &&
          audio.current !== to
        ) {
          to.pause();
        }
      })
      .catch(() => {
        if (fade.current === f) cancelFade();
      });
    frame = requestAnimationFrame(step);
    return true;
  }

  function fallbackStream(reason = "queue-changed", restorePosition?: number) {
    const g = gapless.current;
    if (!g || g.media !== audio.current) return;
    const { info: streamInfo } = g.current;
    const pos = restorePosition ?? g.position();
    releaseGapless();
    resumePosition.current = pos;
    const media = audio.current!;
    media.dataset.gaplessFallback = reason;
    media.src = streamInfo.url;
    media.load();
    setStream({ ...streamInfo });
    if (intent.current) {
      void media
        .play()
        .catch((e) => handlePlayRejection(e, generation.current));
    }
  }

  function advanceGapless(manual = false) {
    const g = gapless.current;
    const s = latest.current;
    const targetIndex = nextQueueIndex(s, !manual);
    const item = s.queue[targetIndex];
    if (!g?.following || !item || item.id !== g.following.id || !intent.current)
      return false;
    radioGeneration.current++;
    if (radioRetryTimer.current) clearTimeout(radioRetryTimer.current);
    const endedID = playID.current;
    const endedPosition = g.duration();
    if (manual) g.media.currentTime = g.following.start;
    if (!g.advance(item.id)) return false;
    if (endedID && endedID !== "starting") {
      endReport.current = api("playback/tick", {
        id: endedID,
        position: manual ? positionRef.current : endedPosition,
        playing: false,
      })
        .then(() => {})
        .catch(() => {});
    }
    gaplessHandoff.current = true;
    generation.current++;
    retry.current = 0;
    playID.current = "";
    syncClockPosition(g.position());
    preloaded.current = null;
    setPreloadedID("");
    setState((previous) => ({ ...previous, index: targetIndex, position: 0 }));
    setNonce((n) => n + 1);
    return true;
  }

  async function refreshStatus() {
    setStatus(await api<Status>("status"));
  }
  async function perform(name: string, action: () => Promise<void>) {
    setBusy(name);
    try {
      await action();
    } catch (e) {
      fail(e);
    } finally {
      setBusy("");
    }
  }
  async function openGoogleLogin() {
    if (googleOpening.current) return;
    googleOpening.current = true;
    try {
      await api("google/start", {});
      if (loginOpen.current) setLoginStarted(true);
      else await api("google/cancel", {});
    } finally {
      googleOpening.current = false;
    }
  }
  async function finishGoogleLogin(background = false) {
    if (googleFinishing.current) return;
    googleFinishing.current = true;
    try {
      await saveChain.current;
      const result = await api<{ cleanupWarning?: string }>(
        "google/complete",
        {},
      );
      requestPlayback(false);
      audio.current?.pause();
      const restored = await api<PlayerState>("state");
      setState(restored);
      setLikes({});
      syncClockPosition(restored.position);
      if (result.cleanupWarning) {
        toast.show({
          title: "Login berhasil",
          message: result.cleanupWarning,
          tone: "warning",
        });
      }
      await refreshStatus();
      setAccountSwitching(false);
      setAccountGeneration((n) => n + 1);
      setLoginStarted(false);
      setLogin(false);
      setReload((n) => n + 1);
      toast.show({
        title: "Google terhubung",
        message: "Koleksi akun siap dimuat.",
        tone: "success",
      });
    } catch (e) {
      if (!background) throw e;
    } finally {
      googleFinishing.current = false;
    }
  }
  function closeGoogleLogin() {
    setLogin(false);
    setLoginStarted(false);
    setAccountSwitching(false);
    setAccountGeneration((n) => n + 1);
    void api("google/cancel", {}).catch(fail);
  }
  function switchGoogleAccount() {
    setAccountSwitching(true);
    setAccountGeneration((n) => n + 1);
    setSettings(false);
    setLogin(true);
  }
  useEffect(() => {
    if (login && !loginStarted && location.hostname === "wails.localhost") {
      void perform("google-start", openGoogleLogin);
    }
  }, [login]);
  useEffect(() => {
    if (!login || !loginStarted) return;
    const timer = setInterval(() => {
      if (!document.hidden) void finishGoogleLogin(true);
    }, 2500);
    return () => clearInterval(timer);
  }, [login, loginStarted]);

  function navigate(next: NavView) {
    setFocusedFull(false);
    setBack((previous) => [...previous, view]);
    setForward([]);
    setView(next);
  }
  function goToArtist(item: Item) {
    if (!item.artistBrowseId) return;
    navigate({
      type: "browse",
      title: item.artist || "Artis",
      kind: "artist",
      id: item.artistBrowseId,
    });
  }
  function goToAlbum(item: Item) {
    if (!item.albumBrowseId) return;
    navigate({
      type: "browse",
      title: item.album || "Album",
      kind: "album",
      id: item.albumBrowseId,
    });
  }
  function recordTrackMeta(items: Item[]) {
    const patches: Record<string, Partial<Item>> = {};
    for (const candidate of items) {
      if (candidate.kind !== "song" || !candidate.id) continue;
      if (
        candidate.album ||
        candidate.albumBrowseId ||
        candidate.artistBrowseId ||
        candidate.year ||
        candidate.releaseDate
      ) {
        patches[candidate.id] = {
          ...(candidate.artist ? { artist: candidate.artist } : {}),
          ...(candidate.artistBrowseId
            ? { artistBrowseId: candidate.artistBrowseId }
            : {}),
          ...(candidate.album ? { album: candidate.album } : {}),
          ...(candidate.albumBrowseId
            ? { albumBrowseId: candidate.albumBrowseId }
            : {}),
          ...(candidate.year ? { year: candidate.year } : {}),
          ...(candidate.releaseDate
            ? { releaseDate: candidate.releaseDate }
            : {}),
        };
      }
    }
    if (!Object.keys(patches).length) return;
    setTrackMeta((previous) => ({ ...previous, ...patches }));
  }
  function persist() {
    if (!ready) return;
    const snapshot = { ...latest.current, position: positionRef.current };
    saveChain.current = saveChain.current
      .catch(() => {})
      .then(() => api("state", snapshot, "PUT").then(() => {}))
      .catch((e) => fail(e));
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<PlayerState>("state"), api<Status>("status")])
      .then(([saved, s]) => {
        if (!cancelled) {
          setState(saved);
          syncClockPosition(saved.position);
          if (saved.queue[saved.index]?.duration) {
            syncClockDuration(saved.queue[saved.index].duration);
          }
          setStatus(s);
          setReady(true);
        }
      })
      .catch(fail);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    api<Features>("preferences")
      .then((value) => {
        if (value?.version === 1) {
          setFeatures({ ...defaultFeatures, ...value });
        }
      })
      .catch(() => {});
  }, []);

  const lastArtworkTrackId = useRef("");
  const artworkResultRef = useRef<ArtworkResult | null>(null);
  artworkResultRef.current = artworkResult;

  useEffect(() => {
    if (!currentDisplay) {
      lastArtworkTrackId.current = "";
      setArtworkResult(null);
      return;
    }
    const trackChanged = lastArtworkTrackId.current !== currentDisplay.id;
    if (trackChanged) {
      lastArtworkTrackId.current = currentDisplay.id;
      setArtworkResult(null);
    } else if (artworkResultRef.current?.motionUrl) {
      // Metadata enrichment (e.g. album arriving later) should not abort or wipe
      // an already-resolved animated artwork for the same track.
      return;
    }

    const c = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const q = new URLSearchParams({
      id: currentDisplay.id,
      title: currentDisplay.title,
      artist: currentDisplay.artist,
      album: currentDisplay.album || "",
      duration: String(currentDisplay.duration || 0),
      kind: currentDisplay.kind,
      thumbnail: currentDisplay.thumbnail || "",
    });

    type ArtworkApiResponse = {
      result?: ArtworkResult;
      statuses?: Array<{ provider: string; state: string }>;
    };

    const runLookup = (attempt: number) => {
      api<ArtworkApiResponse>(
        `artwork?${q}`,
        undefined,
        undefined,
        c.signal,
      )
        .then((v) => {
          if (c.signal.aborted) return;
          const next = v.result || null;
          const hadTransientFailure = Boolean(
            v.statuses?.some((s) => s.state === "failed"),
          );
          if (next && (next.motionUrl || next.albumArtworkUrl || next.colors || next.year)) {
            setArtworkResult(next);
          } else if (trackChanged) {
            setArtworkResult(next);
          }
          if (attempt === 0 && !next?.motionUrl && hadTransientFailure) {
            retryTimer = setTimeout(() => {
              if (!c.signal.aborted) runLookup(1);
            }, 1200);
          }
        })
        .catch(() => {
          if (c.signal.aborted) return;
          if (attempt === 0) {
            retryTimer = setTimeout(() => {
              if (!c.signal.aborted) runLookup(1);
            }, 1200);
          } else if (trackChanged) {
            setArtworkResult(null);
          }
        });
    };

    runLookup(0);
    return () => {
      if (retryTimer !== null) clearTimeout(retryTimer);
      c.abort();
    };
  }, [
    currentDisplay?.id,
    currentDisplay?.title,
    currentDisplay?.artist,
    currentDisplay?.album,
    currentDisplay?.thumbnail,
    currentDisplay?.kind,
  ]);

  // Enrich active playing track with album, albumBrowseId, artistBrowseId, and year if missing.
  // Skip while paused or when autoplay at queue tail is already fetching /api/radio (which also calls recordTrackMeta).
  useEffect(() => {
    if (!ready || !playing || !current || current.kind !== "song") return;
    if (state.autoplay && state.index >= state.queue.length - 1) return;
    const merged = {
      album: current.album || trackMeta[current.id]?.album,
      albumBrowseId: current.albumBrowseId || trackMeta[current.id]?.albumBrowseId,
      artistBrowseId: current.artistBrowseId || trackMeta[current.id]?.artistBrowseId,
    };
    if (merged.album && merged.albumBrowseId && merged.artistBrowseId) return;
    if (trackMetaFetched.current.has(current.id)) return;
    trackMetaFetched.current.add(current.id);
    const controller = new AbortController();
    const id = current.id;
    api<Page>(
      `radio?id=${encodeURIComponent(id)}`,
      undefined,
      undefined,
      controller.signal,
    )
      .then((radio) => {
        if (controller.signal.aborted) return;
        const matched = radio.items.find((entry) => entry.id === id);
        if (matched) recordTrackMeta([matched]);
      })
      .catch(() => {
        trackMetaFetched.current.delete(id);
      });
    return () => controller.abort();
  }, [ready, playing, current?.id, state.autoplay, state.index, state.queue.length]);

  useEffect(() => {
    const q = search.trim();
    const gen = ++searchSuggestionGeneration.current;
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        api<string[]>(
          `suggest?q=${encodeURIComponent(q)}`,
          undefined,
          undefined,
          c.signal,
        )
          .then((v) => {
            if (gen === searchSuggestionGeneration.current && !c.signal.aborted) {
              setSuggestions(Array.isArray(v) ? v : []);
            }
          })
          .catch(() => {}),
      250,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [search]);

  useEffect(() => {
    if (replayOpen) {
      void api<{ events: ListeningEvent[] }>("listening")
        .then((v) => setReplayEvents(v.events || []))
        .catch(fail);
    }
  }, [replayOpen]);

  function updateFeatures(patch: Partial<Features>) {
    const next = { ...defaultFeatures, ...features, ...patch };
    setFeatures(next);
    if (patch.playerMode && patch.playerMode !== features.playerMode) {
      setFocusedFull(patch.playerMode === "full");
    }
    void api("preferences", next, "PUT").catch(fail);
  }

  useEffect(() => {
    document.documentElement.lang = features.language;
  }, [features.language]);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      const color =
        features.theme === "light"
          ? "#faf9f7"
          : features.theme === "oled"
            ? "#000000"
            : "#121316";
      meta.setAttribute("content", color);
    }
  }, [features.theme]);

  // Sample subtle cover tint using native same-origin <img> (zero JS Blob copies!)
  useEffect(() => {
    if (features.coverTint === false) {
      document.documentElement.style.removeProperty("--art-color");
      return;
    }
    const source = artworkResult?.albumArtworkUrl || current?.thumbnail;
    if (!source) {
      document.documentElement.style.removeProperty("--art-color");
      return;
    }
    const resolved = resolveImageSrc(source);
    if (!resolved) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "same-origin";
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 12;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 12, 12);
        const pixels = ctx.getImageData(0, 0, 12, 12).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] < 180) continue;
          r += pixels[i];
          g += pixels[i + 1];
          b += pixels[i + 2];
          n++;
        }
        if (n) {
          document.documentElement.style.setProperty(
            "--art-color",
            `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`,
          );
        }
      } catch {
        document.documentElement.style.removeProperty("--art-color");
      }
    };
    img.onerror = () => {
      if (!cancelled) document.documentElement.style.removeProperty("--art-color");
    };
    img.src = resolved;
    return () => {
      cancelled = true;
    };
  }, [current?.thumbnail, artworkResult?.albumArtworkUrl, features.coverTint]);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(persist, 450);
    return () => clearTimeout(timer);
  }, [state, ready]);

  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(persist, 5000);
    return () => clearInterval(timer);
  }, [ready]);

  useEffect(() => {
    const gen = ++likeLookupGeneration.current;
    if (!current?.id || !status?.google.connected) return;
    const controller = new AbortController();
    const id = current.id;
    const revision = likeRevision.current;
    api<{ liked: boolean; known: boolean }>(
      `like?id=${encodeURIComponent(id)}`,
      undefined,
      undefined,
      controller.signal,
    )
      .then((result) => {
        if (
          result.known &&
          !controller.signal.aborted &&
          gen === likeLookupGeneration.current &&
          revision === likeRevision.current
        ) {
          setLikes((s) => ({ ...s, [id]: result.liked }));
        }
      })
      .catch(() => {});
    return () => {
      likeLookupGeneration.current++;
      controller.abort();
    };
  }, [current?.id, status?.google.connected, status?.google.name, accountGeneration]);

  // Idle when hidden: suspend non-essential 15s status polling while document.hidden
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) clearInterval(timer);
      if (!document.hidden) {
        timer = setInterval(() => {
          if (!document.hidden) void refreshStatus().catch(() => {});
        }, 15000);
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
      } else {
        void refreshStatus().catch(() => {});
        start();
      }
    };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ready]);

  useEffect(() => {
    if (status?.google.expired) {
      requestPlayback(false);
      audio.current?.pause();
      setLogin(true);
    }
  }, [status?.google.expired]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      if (
        intent.current &&
        audio.current?.ended &&
        retry.current === 0 &&
        sourceID.current === currentRef.current?.id
      ) {
        void next(true);
      } else if (intent.current) {
        setNonce((n) => n + 1);
      }
    };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    catalogRequest.current = controller;
    setPage(null);
    setPageError("");
    setLoading(true);
    let path: string;
    if (view.type === "search") {
      path = `search?q=${encodeURIComponent(view.query ?? "")}&kind=${view.kind ?? ""}`;
    } else {
      path = `browse?id=${encodeURIComponent(view.id ?? "FEmusic_home")}${view.params ? `&params=${encodeURIComponent(view.params)}` : ""}`;
    }
    if (view.type === "library" && !status?.google.connected) {
      setLoading(false);
      return;
    }
    api<Page>(path, undefined, undefined, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted && catalogRequest.current === controller) {
          setPage(value);
        }
      })
      .catch((e) => {
        if (e.name !== "AbortError") setPageError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ready, view, reload, status?.google.connected, accountGeneration]);

  useEffect(() => {
    if (fade.current) cancelFade();
    if (audio.current) audio.current.volume = state.volume;
    if (preloaded.current) {
      const spare = slots.current[preloaded.current.slot];
      if (spare) spare.volume = state.volume;
    }
    if (
      nativeModeRef.current &&
      nativeStatusRef.current &&
      nativeStatusRef.current.state !== "stopped" &&
      nativeStatusRef.current.state !== "ended"
    ) {
      void setNativeAudioVolume(state.volume).then(updateNativeStatus).catch(fail);
    }
  }, [state.volume]);

  function isListenAgainContext(item: Item, context: Item[]): boolean {
    if (!context.length) return false;
    const isListenAgainTitle = (title?: string) =>
      /listen\s*again|dengarkan\s*lagi/i.test(title || "");

    // 1. Library "Listen again" pins (AccountPins)
    if (
      view.type === "library" &&
      (item.pinnedToListenAgain ||
        context.some((entry) => entry.pinnedToListenAgain) ||
        libraryTab !== "songs" ||
        !page?.items.some((entry) => entry.id === item.id))
    ) {
      return true;
    }

    // 2. Listen Again "See all" browse page
    if (
      view.type === "browse" &&
      (view.id === "FEmusic_listen_again" ||
        isListenAgainTitle(view.title) ||
        isListenAgainTitle(page?.title))
    ) {
      return true;
    }

    // 3. Home "Listen again" shelf (including 1-item shelves)
    if (view.type === "home" && page?.shelves.length) {
      const listenAgainShelf = page.shelves.find(
        (shelf) =>
          isListenAgainTitle(shelf.title) &&
          shelf.items.some((entry) => entry.id === item.id),
      );
      if (!listenAgainShelf) return false;
      const shelfIDs = new Set(listenAgainShelf.items.map((entry) => entry.id));
      return context.every((entry) => shelfIDs.has(entry.id));
    }

    return false;
  }

  function begin(item: Item, context: Item[], mix = false) {
    cancelFade();
    if (item.kind !== "song") {
      navigate({
        type: "browse",
        title: item.title,
        kind: item.kind,
        id:
          item.browseId ?? (item.playlistId ? `VL${item.playlistId}` : item.id),
      });
      return;
    }
    const token = ++radioGeneration.current;
    const startTrackRadio = !mix && isListenAgainContext(item, context);
    setFocusedFull(true);
    if (radioRetryTimer.current) clearTimeout(radioRetryTimer.current);
    retry.current = 0;
    consecutiveFailures.current = 0;
    requestPlayback(true);
    syncClockPosition(0);
    setState((previous) => {
      if (startTrackRadio) {
        return replaceQueue(previous, [item], item);
      }
      if (!mix) return replaceQueue(previous, context, item);
      const mixed = shuffleUpcoming(
        {
          ...previous,
          queue: context
            .filter((x) => x.kind === "song")
            .map(({ shuffleOrder: _order, ...song }) => song),
          index: -1,
          position: 0,
        },
        true,
      );
      if (!mixed.queue.length) return previous;
      return replaceQueue(
        { ...previous, shuffle: true },
        mixed.queue,
        mixed.queue[0],
      );
    });
    setNonce((n) => n + 1);
    if (startTrackRadio) {
      trackMetaFetched.current.add(item.id);
      void api<Page>(`radio?id=${encodeURIComponent(item.id)}`)
        .then((radio) => {
          if (token !== radioGeneration.current) return;
          recordTrackMeta(radio.items);
          setServiceWarning("");
          setState((previous) => {
            if (
              token !== radioGeneration.current ||
              previous.queue[previous.index]?.id !== item.id
            ) {
              return previous;
            }
            const additions = selectRecommendations(
              radio.items,
              previous.queue,
              new Set<string>(),
            );
            if (!additions.length) return previous;
            additions.forEach((entry) => sessionSeen.current.add(entry.id));
            return {
              ...previous,
              queue: [...previous.queue, ...additions],
            };
          });
        })
        .catch(() => {});
    }
  }

  function pickQueue(index: number, openView = false) {
    cancelFade();
    if (openView) setFocusedFull(true);
    radioGeneration.current++;
    if (radioRetryTimer.current) clearTimeout(radioRetryTimer.current);
    requestPlayback(true);
    retry.current = 0;
    syncClockPosition(0);
    setState((s) => ({ ...s, index, position: 0 }));
    setNonce((n) => n + 1);
  }

  async function next(natural = false, attempt = 0) {
    if (advanceGapless(!natural)) return;
    const s = latest.current;
    const targetIndex = nextQueueIndex(s, natural);
    if (targetIndex >= 0) {
      pickQueue(targetIndex);
      return;
    }
    if (s.autoplay && currentRef.current) {
      setResolving(true);
      const sourceId = currentRef.current.id;
      const token = radioGeneration.current;
      try {
        const radio = await api<Page>(`radio?id=${sourceId}`);
        if (!intent.current || token !== radioGeneration.current) return;
        if (latest.current.queue[latest.current.index]?.id !== sourceId) return;
        setServiceWarning("");
        const additions = selectRecommendations(
          radio.items,
          latest.current.queue,
          sessionSeen.current,
        );
        if (additions.length) {
          additions.forEach((item) => sessionSeen.current.add(item.id));
          setState((previous) => {
            if (
              token !== radioGeneration.current ||
              previous.queue[previous.index]?.id !== sourceId ||
              previous.index + 1 < previous.queue.length
            ) {
              return previous;
            }
            return {
              ...previous,
              queue: [...previous.queue, ...additions],
              index: previous.queue.length,
              position: 0,
            };
          });
          syncClockPosition(0);
          retry.current = 0;
          return;
        }
      } catch {
        if (
          !intent.current ||
          token !== radioGeneration.current ||
          currentRef.current?.id !== sourceId
        )
          return;
        setServiceWarning(
          "Layanan musik belum dapat diakses. Lagu berikutnya akan dicoba lagi; audio yang sudah tersimpan dalam buffer tetap dapat diputar.",
        );
        if (attempt < 3) {
          radioRetryTimer.current = setTimeout(() => {
            if (
              intent.current &&
              token === radioGeneration.current &&
              currentRef.current?.id === sourceId
            ) {
              void next(natural, attempt + 1);
            }
          }, 1000 * 2 ** attempt);
        }
        return;
      } finally {
        if (token === radioGeneration.current) setResolving(false);
      }
    }
    requestPlayback(false);
    audio.current?.pause();
  }

  function previous() {
    const a = audio.current;
    if (a && playbackPosition() > 3) {
      seekPlayback(0);
      syncClockPosition(0);
    } else if (latest.current.index > 0) {
      pickQueue(latest.current.index - 1);
    }
  }

  function toggle() {
    if (intent.current || playing) pausePlayback();
    else playPlayback();
  }

  async function setExclusiveOutput(enabled: boolean) {
    if (enabled === nativeModeRef.current) return;
    if (enabled) {
      cancelFade();
      releaseGapless();
      preloadAbort.current?.abort();
      preloaded.current = null;
      setPreloadedID("");
      nativeHandoff.current = !!playID.current;
      const resume = playbackPosition();
      resumePosition.current = resume;
      syncClockPosition(resume);
      for (const media of slots.current) {
        if (!media) continue;
        media.pause();
        media.removeAttribute("src");
        media.load();
      }
      sourceID.current = currentRef.current?.id ?? "";
      localStorage.setItem("ytmusic.native-exclusive", "true");
      updateNativeStatus(null);
      setNativeMode(true);
      if (intent.current) setNonce((n) => n + 1);
      return;
    }

    const resume = nativeStatusRef.current?.position ?? positionRef.current;
    const isError = nativeStatusRef.current?.state === "error";
    if (isError) requestPlayback(false);
    const shouldResume = intent.current && !isError;
    const activeID = playID.current;
    try {
      await stopNativeSession();
    } catch (error) {
      fail(error);
      return;
    }
    resumePosition.current = resume;
    nativeHandoff.current = !!activeID && activeID !== "starting";
    localStorage.removeItem("ytmusic.native-exclusive");
    setNativeMode(false);
    updateNativeStatus(null);
    syncClockPosition(resume);
    if (shouldResume) setNonce((n) => n + 1);
  }

  function pausePlayback() {
    cancelFade();
    requestPlayback(false);
    radioGeneration.current++;
    if (radioRetryTimer.current) clearTimeout(radioRetryTimer.current);
    if (playID.current === "starting") playID.current = "";
    audio.current?.pause();
    for (const media of slots.current) {
      if (media && media !== audio.current) media.pause();
    }
    generation.current++;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    setResolving(false);
    setBuffering(false);
    if (nativeModeRef.current) {
      void (
        nativeStartPending.current?.then(() => nativeAudioControl("pause")) ??
        nativeAudioControl("pause")
      )
        .then(updateNativeStatus)
        .catch(fail);
    }
    persist();
  }

  function playPlayback() {
    const a = audio.current;
    if (!currentRef.current) return;
    setFocusedFull(true);
    requestPlayback(true);
    retry.current = 0;
    if (nativeModeRef.current) {
      const native = nativeStatusRef.current;
      if (native?.state === "paused") {
        void nativeAudioControl("resume").then(updateNativeStatus).catch(fail);
      } else if (
        !native ||
        native.state === "stopped" ||
        native.state === "ended" ||
        native.state === "error"
      ) {
        setNonce((n) => n + 1);
      }
      return;
    }
    if (!a) return;
    if (sourceID.current === currentRef.current.id && a.src && !a.error) {
      a.play().catch((e) => handlePlayRejection(e, generation.current));
    } else if (!resolving) {
      setNonce((n) => n + 1);
    }
  }

  function handlePlayRejection(error: unknown, ticket: number) {
    if (ticket !== generation.current || !intent.current) return;
    if (error instanceof DOMException && error.name === "AbortError") return;
    playbackFailure(
      error instanceof Error ? error.message : "Audio belum dapat diputar.",
      ticket,
      false,
    );
  }

  function playbackFailure(
    message: string,
    ticket = generation.current,
    _maySkip = true,
  ) {
    if (
      ticket !== generation.current ||
      failedAttempt.current === ticket ||
      !intent.current
    )
      return;
    failedAttempt.current = ticket;
    setPlayError(message);
    setResolving(false);
    setBuffering(false);
    setPlaying(false);
    if (!intent.current || !navigator.onLine) return;
    if (retry.current < 3) {
      const delay = 1000 * 2 ** retry.current++;
      const selectedID = currentRef.current?.id;
      retryTimer.current = setTimeout(() => {
        if (
          intent.current &&
          ticket === generation.current &&
          selectedID === currentRef.current?.id
        ) {
          setNonce((n) => n + 1);
        }
      }, delay);
      return;
    }
    setServiceWarning(
      "Lagu yang dipilih belum dapat dimuat. Pemutaran akan dicoba lagi saat koneksi kembali atau kamu memilih coba lagi.",
    );
  }

  useEffect(() => {
    if (!ready || !playbackRequested) return;
    const items = [current, following].filter((item): item is Item =>
      needsAudioPreparation(item),
    );
    const unique = [...new Map(items.map((item) => [item.id, item])).values()];
    if (!unique.length) return;
    const controller = new AbortController();
    const preparingCurrent = needsAudioPreparation(current);
    void Promise.all(
      unique.map(async (item) => {
        try {
          const result = await api<{ item: Item }>(
            "playback/prepare",
            item,
            undefined,
            controller.signal,
          );
          return {
            original: item,
            item: {
              ...result.item,
              queueSource: item.queueSource,
              recommended: item.recommended,
              shuffleOrder: item.shuffleOrder,
            },
          };
        } catch {
          return { original: item, item };
        }
      }),
    ).then((results) => {
      if (controller.signal.aborted) return;
      results.forEach(({ original }) =>
        audioPrepared.current.add(preparationKey(original)),
      );
      setAudioPreparationRevision((value) => value + 1);
      setState((previous) => ({
        ...previous,
        queue: previous.queue.map((item) => {
          const result = results.find((value) => value.original.id === item.id);
          return result && result.item.id !== item.id
            ? {
                ...result.item,
                queueSource: item.queueSource,
                recommended: item.recommended,
                shuffleOrder: item.shuffleOrder,
              }
            : item;
        }),
      }));
      if (preparingCurrent) setNonce((value) => value + 1);
    });
    return () => controller.abort();
  }, [
    ready,
    playbackRequested,
    current?.id,
    following?.id,
    features.musicOnly,
    accountGeneration,
  ]);

  useEffect(() => {
    const selected = latest.current.queue[latest.current.index];
    const a = audio.current;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    if (!selected) {
      releaseGapless();
      if (a) {
        a.pause();
        a.removeAttribute("src");
        a.load();
      }
      sourceID.current = "";
      playID.current = "";
      requestPlayback(false);
      setPlaying(false);
      setBuffering(false);
      setStream(null);
      syncClockPosition(0);
      syncClockDuration(0);
      preloadAbort.current?.abort();
      preloaded.current = null;
      setPreloadedID("");
      for (const media of slots.current) {
        if (media && media !== a) {
          media.pause();
          media.removeAttribute("src");
          media.load();
        }
      }
      return;
    }
    if (!intent.current || !ready || !a) {
      if (a && sourceID.current && sourceID.current !== selected.id) {
        releaseGapless();
        a.pause();
        a.removeAttribute("src");
        a.load();
        sourceID.current = "";
        playID.current = "";
        setStream(null);
        syncClockDuration(selected.duration);
      }
      return;
    }
    if (needsAudioPreparation(selected)) {
      releaseGapless();
      preloadAbort.current?.abort();
      preloaded.current = null;
      setPreloadedID("");
      if (playID.current && playID.current !== "starting") {
        endReport.current = api("playback/tick", {
          id: playID.current,
          position: positionRef.current,
          playing: false,
        })
          .then(() => {})
          .catch(() => {});
      }
      playID.current = "";
      sourceID.current = "";
      setStream(null);
      for (const media of slots.current) {
        if (media) {
          media.pause();
          media.removeAttribute("src");
          media.load();
        }
      }
      if (nativeMode && nativeStatusRef.current?.state === "playing") {
        preparationPause.current = nativeAudioControl("pause").catch(fail);
      }
      setResolving(true);
      setBuffering(true);
      return;
    }
    if (nativeMode) {
      releaseGapless();
      preloadAbort.current?.abort();
      preloaded.current = null;
      setPreloadedID("");
      const preserveReport = nativeHandoff.current;
      nativeHandoff.current = false;
      const ticket = preserveReport
        ? generation.current
        : ++generation.current;
      const controller = new AbortController();
      if (!preserveReport && playID.current && playID.current !== "starting") {
        endReport.current = api("playback/tick", {
          id: playID.current,
          position: positionRef.current,
          playing: false,
        })
          .then(() => {})
          .catch(() => {});
        playID.current = "";
      } else if (!preserveReport && playID.current === "starting") {
        playID.current = "";
      }
      for (const media of slots.current) {
        if (!media) continue;
        media.pause();
        media.removeAttribute("src");
        media.load();
      }
      sourceID.current = selected.id;
      syncClockDuration(selected.duration);
      setResolving(true);
      setBuffering(true);
      setPlayError("");
      const startPos =
        resumePosition.current > 0
          ? resumePosition.current
          : positionRef.current;
      resumePosition.current = 0;
      const starting = preparationPause.current.then(() => {
        if (controller.signal.aborted) {
          throw new DOMException("Playback cancelled", "AbortError");
        }
        return startNativeAudio(
          selected.id,
          latest.current.quality,
          startPos,
          controller.signal,
        );
      });
      nativeStartPending.current = starting;
      starting
        .then((value) => {
          if (ticket !== generation.current || controller.signal.aborted) return;
          updateNativeStatus(value);
          if (value.mime) {
            setStream({
              url: "",
              mime: value.mime,
              bitrate: value.bitrate ?? 128000,
              sampleRate: value.sampleRate ?? "48000",
              channels: value.channels ?? 2,
              duration: value.duration || selected.duration,
            });
          }
          setResolving(false);
          setBuffering(false);
          void setNativeAudioVolume(latest.current.volume)
            .then(updateNativeStatus)
            .catch(fail);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted || ticket !== generation.current) return;
          const message =
            error instanceof Error
              ? error.message
              : "Exclusive output tidak dapat dimulai.";
          updateNativeStatus({
            state: "error",
            outputMode: "exclusive",
            fallback: "shared-webview-available",
            input: "loopback relay",
            output: "PCM16 stereo 48000 Hz",
            resampled: true,
            position: positionRef.current,
            duration: selected.duration,
            volume: latest.current.volume,
            volumeMode: "software PCM gain",
            seekMode: "decode from relay start; discard to target",
            error: message,
          });
          setResolving(false);
          setBuffering(false);
          setPlaying(false);
          requestPlayback(false);
          setPlayError(message);
        })
        .finally(() => {
          if (nativeStartPending.current === starting) {
            nativeStartPending.current = null;
          }
        });
      return () => controller.abort();
    }
    if (gaplessHandoff.current && gapless.current?.current.id === selected.id) {
      gaplessHandoff.current = false;
      sourceID.current = selected.id;
      setStream(gapless.current.current.info);
      syncClockDuration(gapless.current.duration());
      setResolving(false);
      setBuffering(false);
      setPlayError("");
      void onPlaying();
      return;
    }
    if (
      crossfadePending.current === selected.id &&
      sourceID.current === selected.id
    ) {
      crossfadePending.current = "";
      syncClockPosition(a.currentTime);
      setResolving(false);
      setBuffering(false);
      setPlayError("");
      void onPlaying();
      return;
    }
    releaseGapless();
    const ticket = ++generation.current;
    const controller = new AbortController();
    resumePosition.current = positionRef.current;
    a.pause();
    if (!nativeHandoff.current) playID.current = "";
    nativeHandoff.current = false;
    sourceID.current = "";
    setStream(null);
    setResolving(true);
    setBuffering(true);
    setPlayError("");

    function adopt(streamInfo: StreamInfo, slot: number, reuse: boolean) {
      if (ticket !== generation.current || !intent.current) return;
      const target = slots.current[slot];
      if (!target) return;
      activeSlotRef.current = slot;
      audio.current = target;
      setActiveSlot(slot);
      sourceID.current = selected.id;
      target.volume = latest.current.volume;
      setStream(streamInfo);
      syncClockDuration(streamInfo.duration || selected.duration);
      setResolving(false);
      if (GaplessStream.supported(streamInfo) && features.crossfadeSeconds === 0) {
        delete target.dataset.gaplessFallback;
        gapless.current = new GaplessStream(
          target,
          selected.id,
          streamInfo,
          fallbackStream,
        );
        target.src = gapless.current.url;
        target.load();
      } else if (!reuse) {
        target.src = streamInfo.url;
        target.load();
      } else if (target.readyState >= 1) {
        const resume = resumePosition.current;
        resumePosition.current = 0;
        if (resume > 0 && resume < target.duration - 1) {
          target.currentTime = resume;
        }
      }
      setBuffering(target.readyState < 3 || target.seeking);
      void target.play().catch((e) => handlePlayRejection(e, ticket));
      if (a && a !== target) {
        a.removeAttribute("src");
        a.load();
      }
    }

    const prepared = preloaded.current;
    if (
      prepared &&
      prepared.id === selected.id &&
      prepared.quality === latest.current.quality &&
      Date.now() - prepared.created < 10 * 60 * 1000 &&
      !slots.current[prepared.slot]?.error
    ) {
      preloaded.current = null;
      setPreloadedID("");
      adopt(prepared.info, prepared.slot, true);
      return () => controller.abort();
    }
    preloadAbort.current?.abort();
    preloaded.current = null;
    setPreloadedID("");
    const spare = slots.current[1 - activeSlotRef.current];
    if (spare) {
      spare.removeAttribute("src");
      spare.load();
    }
    api<StreamInfo>(
      "resolve",
      { id: selected.id, quality: latest.current.quality },
      undefined,
      controller.signal,
    )
      .then((result) => {
        if (ticket !== generation.current || !intent.current) return;
        adopt(result, activeSlotRef.current, false);
      })
      .catch((e) => {
        if (e.name !== "AbortError" && ticket === generation.current) {
          playbackFailure(e.message, ticket, false);
        }
      })
      .finally(() => {
        if (ticket === generation.current) setResolving(false);
      });
    return () => {
      controller.abort();
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [current, nonce, ready, nativeMode, features.musicOnly, accountGeneration]);

  useEffect(() => {
    if (
      !ready ||
      !current ||
      following ||
      !state.autoplay ||
      !stream ||
      !intent.current
    )
      return;
    const controller = new AbortController();
    const id = current.id;
    const token = radioGeneration.current;
    api<Page>(
      `radio?id=${encodeURIComponent(id)}`,
      undefined,
      undefined,
      controller.signal,
    )
      .then((radio) => {
        if (
          controller.signal.aborted ||
          !intent.current ||
          token !== radioGeneration.current
        )
          return;
        const snapshot = latest.current;
        if (
          !snapshot.autoplay ||
          snapshot.queue[snapshot.index]?.id !== id ||
          snapshot.index + 1 < snapshot.queue.length
        )
          return;
        const additions = selectRecommendations(
          radio.items,
          snapshot.queue,
          sessionSeen.current,
        );
        additions.forEach((item) => sessionSeen.current.add(item.id));
        setServiceWarning("");
        setState((previous) => {
          if (
            !previous.autoplay ||
            previous.queue[previous.index]?.id !== id ||
            previous.index + 1 < previous.queue.length
          )
            return previous;
          return additions.length
            ? { ...previous, queue: [...previous.queue, ...additions] }
            : previous;
        });
      })
      .catch(() => {
        if (!controller.signal.aborted && intent.current) {
          setServiceWarning(
            "Layanan musik belum dapat diakses. Audio yang sudah tersimpan dalam buffer tetap dapat diputar; lagu berikutnya akan dicoba lagi saat diperlukan.",
          );
        }
      });
    return () => controller.abort();
  }, [ready, current?.id, following?.id, state.autoplay, state.repeat, stream]);

  useEffect(() => {
    if (nativeMode || needsAudioPreparation(following)) return;
    if (
      gapless.current?.following &&
      gapless.current.following.id !== following?.id
    ) {
      fallbackStream();
    }
    if (
      !ready ||
      !following ||
      !current ||
      !stream ||
      sourceID.current !== current.id ||
      (!gapless.current &&
        audio.current?.src !== new URL(stream.url, location.href).href)
    )
      return;
    if (
      gapless.current?.following?.id === following.id ||
      (preloaded.current?.id === following.id &&
        preloaded.current.quality === state.quality)
    )
      return;
    const controller = new AbortController();
    preloadAbort.current?.abort();
    preloadAbort.current = controller;
    const slot = 1 - activeSlotRef.current;
    const media = slots.current[slot];
    if (!media) return;
    preloaded.current = null;
    setPreloadedID("");
    media.removeAttribute("src");
    media.load();
    api<StreamInfo>(
      "resolve",
      { id: following.id, quality: state.quality },
      undefined,
      controller.signal,
    )
      .then((streamInfo) => {
        if (controller.signal.aborted || slot === activeSlotRef.current) return;
        const g = gapless.current;
        if (g?.canAppend(streamInfo) && features.crossfadeSeconds === 0) {
          preloaded.current = {
            id: following.id,
            quality: state.quality,
            info: streamInfo,
            slot,
            created: Date.now(),
          };
          void g.prepare(following.id, streamInfo, controller.signal, () => {
            if (!controller.signal.aborted && gapless.current === g) {
              setPreloadedID(following.id);
            }
          });
          return;
        }
        preloaded.current = {
          id: following.id,
          quality: state.quality,
          info: streamInfo,
          slot,
          created: Date.now(),
        };
        media.preload = "auto";
        media.src = streamInfo.url;
        media.load();
      })
      .catch(() => {});
    return () => controller.abort();
  }, [
    following?.id,
    current?.id,
    state.index,
    state.repeat,
    state.quality,
    stream,
    ready,
    nonce,
    nativeMode,
    features.musicOnly,
    accountGeneration,
    audioPreparationRevision,
  ]);

  useEffect(
    () => () => {
      releaseGapless();
      preloadAbort.current?.abort();
      if (retryTimer.current) clearTimeout(retryTimer.current);
    },
    [],
  );

  function canPlay(media: HTMLAudioElement, slot: number) {
    if (media !== audio.current) {
      if (preloaded.current?.slot === slot && media.readyState >= 3) {
        setPreloadedID(preloaded.current.id);
      }
      return;
    }
    if (media.readyState >= 3 && !media.seeking) setBuffering(false);
    if (intent.current && media.paused && !media.error) {
      void media
        .play()
        .catch((e) => handlePlayRejection(e, generation.current));
    }
  }

  function commitSeek(value: number) {
    cancelFade();
    syncClockPosition(value);
    if (nativeModeRef.current) {
      seekPlayback(value);
      persist();
      return;
    }
    if (audio.current) {
      if (audio.current.readyState >= 1) seekPlayback(value);
      else resumePosition.current = value;
      setBuffering(intent.current && audio.current.readyState < 3);
    }
    persist();
  }

  async function onPlaying() {
    setPlaying(true);
    setBuffering(false);
    setPlayError("");
    if (currentRef.current?.id) sessionSeen.current.add(currentRef.current.id);
    consecutiveFailures.current = 0;
    if (playID.current) {
      if (playID.current !== "starting") {
        await api("playback/tick", {
          id: playID.current,
          position: playbackPosition(),
          playing: true,
        }).catch(() => {});
      }
      return;
    }
    if (!currentRef.current) return;
    playID.current = "starting";
    const item = {
      ...currentRef.current,
      duration: Math.round(playbackDuration() || currentRef.current.duration),
    };
    const selectedGeneration = generation.current;
    try {
      await endReport.current;
      if (selectedGeneration !== generation.current || !intent.current) return;
      const result = await api<{ id: string }>("playback/start", item);
      if (selectedGeneration === generation.current) playID.current = result.id;
    } catch (e) {
      playID.current = "";
      fail(e);
    }
  }

  useEffect(() => {
    const timer = setInterval(() => {
      const native = nativeStatusRef.current;
      if (
        nativeModeRef.current &&
        native &&
        playID.current &&
        playID.current !== "starting"
      ) {
        api("playback/tick", {
          id: playID.current,
          position: native.position,
          playing: native.state === "playing",
        }).catch(() => {});
        return;
      }
      const a = audio.current;
      if (a && playID.current && playID.current !== "starting") {
        api("playback/tick", {
          id: playID.current,
          position: playbackPosition(),
          playing: !a.paused && !a.ended && a.readyState >= 3,
        }).catch(() => {});
      }
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  // Native WASAPI polling updates external playbackClock without re-rendering root App unless state changes!
  useEffect(() => {
    if (!nativeMode) return;
    const timer = setInterval(() => {
      const polledSource = sourceID.current;
      void nativeAudioStatus()
        .then((value) => {
          if (
            nativeStartPending.current ||
            !polledSource ||
            polledSource !== sourceID.current ||
            polledSource !== currentRef.current?.id
          )
            return;
          const prev = nativeStatusRef.current;
          nativeStatusRef.current = value;
          syncClockPosition(value.position);
          if (value.duration > 0) syncClockDuration(value.duration);
          // Only trigger React state update when status fields other than position change
          if (
            !prev ||
            prev.state !== value.state ||
            prev.error !== value.error ||
            prev.output !== value.output ||
            prev.volume !== value.volume
          ) {
            setNativeStatus(value);
          }
          setPlaying(value.state === "playing");
          setBuffering(value.state === "starting");
          if (value.state === "playing" || value.state === "starting") {
            nativeEndedTrack.current = "";
          }
          if (
            value.state === "playing" &&
            intent.current &&
            playID.current !== "starting" &&
            !playID.current
          ) {
            void onPlaying();
          }
          if (value.state === "error") {
            requestPlayback(false);
            setPlayError(value.error || "Exclusive output berhenti.");
          }
          if (
            value.state === "ended" &&
            currentRef.current &&
            nativeEndedTrack.current !== currentRef.current.id
          ) {
            nativeEndedTrack.current = currentRef.current.id;
            const id = playID.current;
            if (id && id !== "starting") {
              endReport.current = api("playback/tick", {
                id,
                position: value.position,
                playing: false,
              })
                .then(() => {})
                .catch(() => {});
            }
            playID.current = "";
            requestPlayback(true);
            void next(true);
          }
        })
        .catch(() => {});
    }, 250);
    return () => clearInterval(timer);
  }, [nativeMode]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    if (currentDisplay) {
      const artSrc = currentDisplay.thumbnail
        ? upgradeArtworkUrl(currentDisplay.thumbnail, 544)
        : "";
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentDisplay.title,
        artist: currentDisplay.artist,
        album: currentDisplay.album ?? "",
        artwork: artSrc ? [{ src: artSrc }] : [],
      });
    } else {
      navigator.mediaSession.metadata = null;
    }
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, [currentDisplay?.id, currentDisplay?.title, currentDisplay?.artist, currentDisplay?.album, currentDisplay?.thumbnail, playing]);

  useEffect(() => {
    if (!ready) return;
    const snapshot = {
      title: current?.title ?? "",
      artist: current?.artist ?? "",
      hasTrack: !!current,
      playing,
      canNext: !!current && (state.index + 1 < state.queue.length || state.autoplay),
      canPrevious: !!current,
    };
    nativeMediaChain.current = nativeMediaChain.current
      .catch(() => {})
      .then(() => api("native-media", snapshot))
      .then(() => {})
      .catch(() => {});
  }, [ready, current, playing, state.index, state.queue.length, state.autoplay]);

  mediaActions.current = {
    play: playPlayback,
    pause: pausePlayback,
    stop: pausePlayback,
    previoustrack: previous,
    nexttrack: () => {
      requestPlayback(true);
      void next();
    },
    seekto: (event) => {
      if ((audio.current || nativeModeRef.current) && event.seekTime !== undefined) {
        commitSeek(event.seekTime);
      }
    },
  };

  useEffect(() => {
    const onCommand = (event: Event) => {
      const action = (event as CustomEvent<MediaSessionAction>).detail;
      mediaActions.current[action]?.({ action });
    };
    window.addEventListener("ytm-media-command", onCommand);
    return () => window.removeEventListener("ytm-media-command", onCommand);
  }, []);

  useEffect(() => {
    let active = true;
    api<{ desktop: boolean; maximized: boolean }>("window/state")
      .then((res) => {
        if (active && typeof res.maximized === "boolean") {
          setWindowMaximized(res.maximized);
        }
      })
      .catch(() => {});

    const onWindowState = (event: Event) => {
      const detail = (event as CustomEvent<{ maximized?: boolean }>).detail;
      if (typeof detail?.maximized === "boolean") {
        setWindowMaximized(detail.maximized);
      }
    };
    window.addEventListener("ytm-window-state", onWindowState);
    const uninstallResize = installFramelessResize(
      () => windowMaximizedRef.current,
    );
    return () => {
      active = false;
      window.removeEventListener("ytm-window-state", onWindowState);
      uninstallResize();
    };
  }, []);

  useEffect(() => {
    setMainScrolled(false);
    if (mainContentRef.current && !focusedFull) {
      mainContentRef.current.scrollTop = 0;
    }
  }, [view.type, view.id, view.query, focusedFull]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const actions = [
      "play",
      "pause",
      "stop",
      "previoustrack",
      "nexttrack",
      "seekto",
    ] as const;
    for (const action of actions) {
      navigator.mediaSession.setActionHandler(action, (details) =>
        mediaActions.current[action]?.(details),
      );
    }
    return () => {
      for (const action of actions) {
        navigator.mediaSession.setActionHandler(action, null);
      }
    };
  }, []);

  // Global keyboard shortcuts: Space, J/L (±10s), M (mute), Q (toggle queue)
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.isContentEditable ||
        target?.closest(
          'input,textarea,select,[contenteditable="true"],[role="dialog"]',
        )
      )
        return;

      if (e.code === "Space" && !target?.closest('button,[role="button"]')) {
        e.preventDefault();
        toggle();
      } else if (e.code === "KeyJ" && !e.ctrlKey && !e.metaKey && !e.altKey && sourceID.current) {
        commitSeek(Math.max(0, playbackPosition() - 10));
      } else if (e.code === "KeyL" && !e.ctrlKey && !e.metaKey && !e.altKey && sourceID.current) {
        const dur = playbackDuration();
        commitSeek(Math.min(dur || playbackPosition() + 10, playbackPosition() + 10));
      } else if (e.code === "KeyM" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setState((s) => ({ ...s, volume: s.volume ? 0 : 0.7 }));
      } else if (e.code === "KeyQ" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (focusedFull && fullPlayerTab === "next") {
          setFocusedFull(false);
        } else {
          setFullPlayerTab("next");
          setFocusedFull(true);
        }
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [playing, current, focusedFull, fullPlayerTab]);

  function add(item: Item, nextItem: boolean) {
    setState((s) => addQueue(s, item, nextItem));
    toast.show({
      message: nextItem
        ? "Ditambahkan setelah lagu ini"
        : "Ditambahkan ke antrean",
      tone: "neutral",
      autoClose: 1800,
    });
  }

  function remove(index: number) {
    if (index === latest.current.index) {
      syncClockPosition(0);
    }
    setState((s) => removeQueue(s, index));
  }

  async function like(item: Item) {
    likeRevision.current++;
    await perform("like", async () => {
      const checked = await api<{ liked: boolean; known: boolean }>(
        `like?id=${encodeURIComponent(item.id)}`,
      );
      if (!checked.known) {
        throw new Error("Status like belum dapat diperiksa. Coba lagi sebentar.");
      }
      const liked = !checked.liked;
      await api("like", { id: item.id, liked });
      setLikes((s) => ({ ...s, [item.id]: liked }));
      toast.show({
        message: liked ? "Lagu disukai di akun Google" : "Like dihapus",
        tone: "neutral",
      });
    });
  }

  async function choosePlaylist(item: Item) {
    setPlaylistTarget(item);
    setPlaylistID(null);
    await perform("playlists", async () => {
      const p = await api<Page>("browse?id=FEmusic_liked_playlists");
      setPlaylists(p.items.filter((i) => i.kind === "playlist"));
    });
  }

  function handleChangeAlbum(item: Item, saved: boolean) {
    const albumBrowseID = item.browseId?.startsWith("MPRE")
      ? item.browseId
      : item.id.startsWith("MPRE")
        ? item.id
        : undefined;
    void perform("album-library", async () => {
      const account = albumAccountRef.current;
      const result = await api<{
        accepted: boolean;
        confirmed: boolean;
        saved?: boolean;
      }>("album/library", {
        ...(item.playlistId ? { playlistId: item.playlistId } : {}),
        ...(albumBrowseID ? { browseId: albumBrowseID } : {}),
        saved,
      });
      if (account !== albumAccountRef.current) return;
      if (result.confirmed && typeof result.saved === "boolean") {
        const value = result.saved;
        setAlbumSaved((previous) => ({ ...previous, [item.id]: value }));
        toast.show({
          message: t(features.language, value ? "albumSaved" : "albumRemoved"),
          tone: "neutral",
        });
      } else {
        toast.show({
          message: t(features.language, "albumUnconfirmed"),
          tone: "warning",
        });
      }
      setReload((value) => value + 1);
    });
  }

  function renderTrackMenu(item: Item, index?: number) {
    return (
      <TrackMenu
        item={item}
        index={index}
        queueLength={state.queue.length}
        page={page}
        viewType={view.type}
        viewId={view.id}
        language={features.language}
        googleConnected={!!status?.google.connected}
        canEditAccount={canEditAccount}
        busy={busy}
        likes={likes}
        albumSaved={albumSaved}
        onAddQueue={add}
        onLike={(it) => void like(it)}
        onChoosePlaylist={(it) => void choosePlaylist(it)}
        onPlaylistAction={setPlaylistAction}
        onChangeAlbum={handleChangeAlbum}
        onRemoveFromPlaylist={(it) =>
          void perform("playlist-remove", async () => {
            await api("playlist/remove", {
              playlistId: view.id,
              videoId: it.id,
              setVideoId: it.setVideoId,
            });
            setReload((n) => n + 1);
            toast.show({
              message: "Lagu dihapus dari playlist",
              tone: "neutral",
            });
          })
        }
        onReorderPlaylist={(it, beforeSetVideoId) =>
          void perform("playlist-reorder", async () => {
            await api("playlist/reorder", {
              playlistId: view.id,
              setVideoId: it.setVideoId,
              beforeSetVideoId,
            });
            setReload((n) => n + 1);
          })
        }
        onMoveQueue={(from, to) => setState((s) => moveQueue(s, from, to))}
        onRemoveQueue={remove}
        onGoToArtist={goToArtist}
        onGoToAlbum={goToAlbum}
      />
    );
  }

  return (
    <div
      data-theme={features.theme}
      className={`app-shell player-${features.playerMode} theme-${features.theme} ${focusedFull ? "is-full-player-active" : ""} ${mainScrolled && !focusedFull ? "is-scrolled" : ""} ${windowMaximized ? "is-maximized" : ""} ${features.reduceMotion ? "reduce-motion" : ""} font-${features.font} ${features.coverTint === false ? "no-cover-tint" : ""}`}
    >
      <Titlebar
        language={features.language}
        maximized={windowMaximized}
        onMinimize={() => {
          void api("window/minimize", {}).catch(() => {});
        }}
        onToggleMaximize={() => {
          void api<{ ok: boolean; maximized?: boolean }>("window/toggle-maximize", {})
            .then((res) => {
              if (typeof res.maximized === "boolean") {
                setWindowMaximized(res.maximized);
              }
            })
            .catch(() => {});
        }}
        onClose={() => {
          void api("window/close", {}).catch(() => {});
        }}
      />
      {[0, 1].map((slot) => (
        <audio
          key={slot}
          ref={(element) => {
            slots.current[slot] = element;
            if (slot === activeSlotRef.current) audio.current = element;
          }}
          data-active={slot === activeSlot}
          preload="auto"
          onPlaying={(event) => {
            if (event.currentTarget === audio.current) void onPlaying();
          }}
          onPause={(event) => {
            if (event.currentTarget !== audio.current) return;
            setPlaying(false);
            if (!intent.current) setBuffering(false);
            const a = audio.current;
            if (a && playID.current && playID.current !== "starting") {
              void api("playback/tick", {
                id: playID.current,
                position: playbackPosition(),
                playing: false,
              }).catch(() => {});
            }
          }}
          onLoadedMetadata={(event) => {
            if (event.currentTarget !== audio.current) return;
            const a = audio.current;
            if (!a) return;
            if (Number.isFinite(playbackDuration())) {
              syncClockDuration(playbackDuration());
            }
            const restore = resumePosition.current;
            resumePosition.current = 0;
            if (restore > 0 && restore < playbackDuration() - 1) {
              seekPlayback(restore);
            }
          }}
          onTimeUpdate={(event) => {
            if (event.currentTarget !== audio.current) return;
            const a = audio.current;
            if (!a) return;
            if (
              crossfadeRuntimeAvailable &&
              features.crossfadeSeconds > 0 &&
              startCrossfade()
            )
              return;
            const g = gapless.current;
            if (g?.following && a.currentTime >= g.following.start) {
              if (advanceGapless()) return;
              fallbackStream();
            }
            // Isolated external clock update — ZERO App re-renders!
            syncClockPosition(playbackPosition());
          }}
          onEnded={(event) => {
            if (event.currentTarget !== audio.current) return;
            if (fade.current) return;
            if (gapless.current?.following && advanceGapless()) return;
            playID.current = "";
            requestPlayback(true);
            void next(true);
          }}
          onCanPlay={(event) => canPlay(event.currentTarget, slot)}
          onWaiting={(event) => {
            if (event.currentTarget === audio.current && intent.current) {
              setBuffering(true);
            }
          }}
          onStalled={(event) => {
            if (
              event.currentTarget === audio.current &&
              intent.current &&
              event.currentTarget.readyState < 3
            ) {
              setBuffering(true);
            }
          }}
          onSeeking={(event) => {
            if (event.currentTarget === audio.current && intent.current) {
              setBuffering(true);
            }
          }}
          onSeeked={(event) => {
            if (event.currentTarget === audio.current) {
              setBuffering(
                intent.current && event.currentTarget.readyState < 3,
              );
              if (event.currentTarget.readyState >= 3) {
                canPlay(event.currentTarget, slot);
              }
            }
          }}
          onError={(event) => {
            const media = event.currentTarget;
            if (media !== audio.current) {
              if (preloaded.current?.slot === slot) {
                preloaded.current = null;
                setPreloadedID("");
              }
              return;
            }
            const code = media.error?.code;
            if (!sourceID.current || !code || code === 1) return;
            if (gapless.current) {
              fallbackStream(`media-error:${code}`);
              return;
            }
            playbackFailure(
              code === 2
                ? "Koneksi audio terputus. Mencoba memulihkan lagu yang sama."
                : code === 3
                  ? "Audio gagal didekode. Mencoba stream kembali."
                  : "Format audio ini belum dapat diputar.",
              generation.current,
              code !== 2,
            );
          }}
        />
      ))}

      <Topbar
        canBack={focusedFull || back.length > 0}
        canForward={forward.length > 0}
        search={search}
        suggestions={suggestions}
        searchHistory={[]}
        status={status}
        language={features.language}
        searchInputRef={searchInputRef}
        onGoHome={() => navigate(initialView)}
        onBack={() => {
          if (focusedFull) {
            setFocusedFull(false);
            return;
          }
          const prev = back[back.length - 1];
          if (prev) {
            setBack((s) => s.slice(0, -1));
            setForward((s) => [...s, view]);
            setView(prev);
          }
        }}
        onForward={() => {
          const nextView = forward[forward.length - 1];
          if (nextView) {
            setFocusedFull(false);
            setForward((s) => s.slice(0, -1));
            setBack((s) => [...s, view]);
            setView(nextView);
          }
        }}
        onSearchChange={setSearch}
        onSearchSubmit={(query) => {
          searchSuggestionGeneration.current++;
          setSuggestions([]);
          if (query) {
            navigate({
              type: "search",
              title: "Hasil pencarian",
              query,
              kind: "",
            });
          }
        }}
        onClearSearch={() => setSearch("")}
        onSelectSuggestion={(item) => {
          searchSuggestionGeneration.current++;
          setSearch(item);
          navigate({
            type: "search",
            title: "Hasil pencarian",
            query: item,
            kind: "",
          });
          setSuggestions([]);
        }}
        onOpenSettings={() => setSettings(true)}
        onOpenAccount={() =>
          status?.google.connected ? setSettings(true) : setLogin(true)
        }
      />

      {focusedFull && (
        <div className="sidebar-hover-zone" aria-hidden="true" />
      )}

      <Sidebar
        view={view}
        language={features.language}
        onNavigate={navigate}
        onOpenReplay={() => {
          setFocusedFull(false);
          setReplayOpen(true);
        }}
      />

      <main
        ref={mainContentRef}
        className={`main-content ${focusedFull ? "is-full-player" : ""}`}
        onScroll={(event) => {
          if (focusedFull) return;
          const next = event.currentTarget.scrollTop > 12;
          setMainScrolled((prev) => (prev === next ? prev : next));
        }}
      >
        {!online && (
          <Alert
            tone="warning"
            icon={<AlertCircle size={16} />}
            className="main-alert"
          >
            Koneksi terputus. Musik akan dicoba lagi setelah koneksi kembali jika
            belum kamu pause.
          </Alert>
        )}
        {online && serviceWarning && (
          <Alert
            tone="warning"
            icon={<AlertCircle size={16} />}
            role="alert"
            className="main-alert"
          >
            {serviceWarning}
          </Alert>
        )}

        {focusedFull ? (
          <FullPlayerView
            item={currentDisplay}
            artwork={artworkResult}
            queue={state.queue}
            index={state.index}
            playing={playing}
            preloadedID={preloadedID}
            autoplay={state.autoplay}
            activeTab={fullPlayerTab}
            onTabChange={setFullPlayerTab}
            stream={stream}
            nativeMode={nativeMode}
            nativeStatus={nativeStatus}
            volume={state.volume}
            buffering={buffering}
            resolving={resolving}
            readyState={audio.current?.readyState ?? 0}
            bufferedSeconds={bufferedAheadSeconds()}
            seek={commitSeek}
            onPick={(idx) => pickQueue(idx, true)}
            onMoveQueue={(from, to) => setState((s) => moveQueue(s, from, to))}
            onClearQueue={() => {
              requestPlayback(false);
              audio.current?.pause();
              setState((s) => ({ ...s, queue: [], index: -1, position: 0 }));
              syncClockPosition(0);
            }}
            onToggleAutoplay={(checked) =>
              setState((s) => ({ ...s, autoplay: checked }))
            }
            onToggleExclusive={(enabled) => void setExclusiveOutput(enabled)}
            renderTrackMenu={renderTrackMenu}
            reduceMotion={features.reduceMotion}
            language={features.language}
          />
        ) : (
          <CatalogContent
            view={view}
            page={page}
            loading={loading}
            pageError={pageError}
            status={status}
            features={features}
            current={current}
            playing={playing}
            canEditAccount={canEditAccount}
            accountSwitching={accountSwitching}
            accountGeneration={accountGeneration}
            busy={busy}
            libraryTab={libraryTab}
            sortBy={sortBy}
            layout={layout}
            onBegin={begin}
            onBrowseShelf={(shelf: Shelf) =>
              navigate({
                type: "browse",
                id: shelf.browseId,
                title: shelf.title,
                params: shelf.params,
              })
            }
            onOpenLogin={() => setLogin(true)}
            onReload={() => setReload((n) => n + 1)}
            onLoadMore={() => {
              if (!page?.continuation) return;
              void perform("more", async () => {
                const token = page.continuation!;
                const owner = catalogRequest.current;
                if (!owner || owner.signal.aborted) return;
                let continuation: Page;
                try {
                  continuation = await api<Page>(
                    `continue?endpoint=${view.type === "search" ? "search" : "browse"}&token=${encodeURIComponent(token)}`,
                    undefined,
                    undefined,
                    owner.signal,
                  );
                } catch (error) {
                  if (owner.signal.aborted || catalogRequest.current !== owner)
                    return;
                  throw error;
                }
                setPage((previous) =>
                  !owner.signal.aborted &&
                  catalogRequest.current === owner &&
                  previous?.continuation === token
                    ? {
                        ...previous,
                        continuation: continuation.continuation,
                        items: appendCatalogItems(
                          previous.items,
                          continuation.items,
                        ),
                        shelves: [...previous.shelves, ...continuation.shelves],
                      }
                    : previous,
                );
              });
            }}
            onCreatePlaylist={() => setPlaylistAction({ kind: "create" })}
            onSearchKind={(kind) => setView((s) => ({ ...s, kind }))}
            onLibraryTab={(tab) => {
              const selected = tab || "playlists";
              setLibraryTab(selected);
              const ids: Record<string, string> = {
                playlists: "FEmusic_liked_playlists",
                songs: "VLLM",
                albums: "FEmusic_liked_albums",
                artists: "FEmusic_library_corpus_track_artists",
              };
              setView((s) => ({ ...s, id: ids[selected] }));
            }}
            onSortChange={setSortBy}
            onLayoutChange={setLayout}
            renderTrackMenu={renderTrackMenu}
            likes={likes}
            onLike={(item) => void like(item)}
            albumSaved={albumSaved}
            onChangeAlbum={handleChangeAlbum}
            onTogglePlay={toggle}
          />
        )}
      </main>

      <PlayerDock
        current={currentDisplay}
        artworkUrl={artworkResult?.albumArtworkUrl}
        artworkYear={artworkResult?.year}
        currentLiked={currentLiked}
        canLike={Boolean(status?.google.connected && busy !== "like")}
        ready={ready}
        playing={playing}
        playbackRequested={playbackRequested}
        resolving={resolving}
        buffering={buffering}
        hasSource={!!sourceID.current}
        shuffle={!!state.shuffle}
        repeat={state.repeat || "off"}
        volume={state.volume}
        nativeMode={nativeMode}
        nativeStatus={nativeStatus}
        playerOpen={focusedFull}
        playError={playError}
        language={features.language}
        onTogglePlayer={() => setFocusedFull((open) => !open)}
        onLike={() => {
          if (current) void like(current);
        }}
        onToggleShuffle={() =>
          setState((s) => shuffleUpcoming(s, !s.shuffle))
        }
        onPrevious={previous}
        onTogglePlay={toggle}
        onNext={() => {
          requestPlayback(true);
          void next();
        }}
        onCycleRepeat={() =>
          setState((s) => ({
            ...s,
            repeat:
              !s.repeat || s.repeat === "off"
                ? "all"
                : s.repeat === "all"
                  ? "one"
                  : "off",
          }))
        }
        onCommitSeek={commitSeek}
        onToggleExclusive={(enabled) => void setExclusiveOutput(enabled)}
        onAddToPlaylist={() => {
          if (current) void choosePlaylist(current);
        }}
        onPlayNext={(item) => add(item, true)}
        onAddToQueue={(item) => add(item, false)}
        onGoToArtist={goToArtist}
        onGoToAlbum={goToAlbum}
        onVolumeChange={(v) => setState((s) => ({ ...s, volume: v }))}
        onToggleMute={() =>
          setState((s) => ({ ...s, volume: s.volume ? 0 : 0.7 }))
        }
        onRetryPlay={() => {
          requestPlayback(true);
          retry.current = 0;
          setNonce((n) => n + 1);
        }}
        onDismissError={() => setPlayError("")}
      />

      {playlistAction && canEditAccount && (
        <PlaylistEditor
          key={`${accountGeneration}:${playlistAction.kind}`}
          action={playlistAction}
          language={features.language}
          onClose={() => setPlaylistAction(null)}
          onSaved={() => {
            setPlaylistAction(null);
            setReload((value) => value + 1);
          }}
        />
      )}

      <GoogleLoginModal
        open={login}
        loginStarted={loginStarted}
        busy={busy}
        onClose={closeGoogleLogin}
        onStart={() => void perform("google-start", openGoogleLogin)}
        onComplete={() =>
          void perform("google-complete", () => finishGoogleLogin())
        }
      />

      {settings && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settings}
            onClose={() => setSettings(false)}
            status={status}
            features={features}
            state={state}
            page={page}
            current={currentDisplay}
            nativeMode={nativeMode}
            busy={busy}
            replayEvents={replayEvents}
            replayPeriod={replayPeriod}
            onReplayPeriod={setReplayPeriod}
            onLoadReplay={() =>
              void api<{ events: ListeningEvent[] }>("listening")
                .then((v) => setReplayEvents(v.events || []))
                .catch(fail)
            }
            onUpdateFeatures={updateFeatures}
            onUpdateArtwork={setArtworkResult}
            onUpdateQuality={(quality) =>
              setState((s) => ({ ...s, quality }))
            }
            onToggleAutoplay={(autoplay) =>
              setState((s) => ({ ...s, autoplay }))
            }
            onSwitchAccount={switchGoogleAccount}
            onLogout={() =>
              void perform("logout", async () => {
                setAccountSwitching(true);
                setAccountGeneration((n) => n + 1);
                requestPlayback(false);
                audio.current?.pause();
                await api("google/logout", {});
                setState(await api<PlayerState>("state"));
                syncClockPosition(0);
                setLikes({});
                await refreshStatus();
                setAccountSwitching(false);
                setView(initialView);
              })
            }
            onPerform={perform}
            onRefreshStatus={refreshStatus}
            onFail={fail}
          />
        </Suspense>
      )}

      {replayOpen && (
        <Suspense fallback={null}>
          <ReplayModal
            open={replayOpen}
            onClose={() => setReplayOpen(false)}
            events={replayEvents}
            period={replayPeriod}
            onPeriod={setReplayPeriod}
            genreEnabled={features.genreEnabled}
            language={features.language}
          />
        </Suspense>
      )}

      <PlaylistPickerModal
        target={playlistTarget}
        playlists={playlists}
        playlistID={playlistID}
        busy={busy}
        onSelect={setPlaylistID}
        onClose={() => setPlaylistTarget(null)}
        onAdd={() =>
          void perform("playlist-add", async () => {
            await api("playlist/add", {
              playlistId: playlistID,
              videoId: playlistTarget?.id,
            });
            setPlaylistTarget(null);
            toast.show({
              message: "Lagu ditambahkan ke playlist",
              tone: "success",
            });
          })
        }
      />
    </div>
  );
}
