import { useEffect, useRef, useState } from "react";
import { GaplessStream } from "./GaplessStream";
import { HeaderClock } from "./HeaderClock";
import type { ReactNode } from "react";
import {
  ActionIcon,
  Alert,
  Avatar,
  Badge,
  Button,
  Divider,
  Group,
  Loader,
  Menu,
  Modal,
  PasswordInput,
  SegmentedControl,
  Select,
  Slider,
  Stack,
  Switch,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  AudioLines,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Disc3,
  Ellipsis,
  ExternalLink,
  GripVertical,
  Heart,
  Home,
  Info,
  Library,
  ListEnd,
  ListMusic,
  LogIn,
  LogOut,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Settings,
  Square,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { api } from "./api";
import { nativeAudioControl, nativeAudioStatus, seekNativeAudio, setNativeAudioVolume, startNativeAudio } from "./NativeAudio";
import { ShelfCarousel } from "./ShelfCarousel";
import { LyricsPanel } from "./LyricsPanel";
import { IntegrationPanel } from "./IntegrationPanel";
import { playerText } from "./PlayerFeatures";
import { ReplayView, aggregateReplay } from "./Replay";
import { ArtworkPanel } from "./ArtworkPanel";
import { AccountPins } from "./AccountPins";
import {PlaylistEditor} from "./PlaylistEditor";
import type {PlaylistAction} from "./PlaylistEditor";
import { t } from "./i18n";
import type { Period } from "./Replay";
import { ramp, type Fade } from "./Crossfade";
import type { ListeningEvent } from "./types";
import { addQueue, moveQueue, removeQueue, replaceQueue, time, nextQueueIndex, shuffleUpcoming, selectRecommendations } from "./queue";
import { defaults } from "./types";
import { defaultFeatures } from "./types";
import type { Features, Item, NativeAudioStatus, Page, PlayerState, Status, StreamInfo } from "./types";

type View = {
  type: "home" | "explore" | "library" | "search" | "browse";
  title: string;
  id?: string;
  query?: string;
  params?: string;
  kind?: string;
};
const initialView: View = { type: "home", title: "Home", id: "FEmusic_home" };
const fail = (error: unknown): void => {
  notifications.show({
    title: "Belum berhasil",
    message: error instanceof Error ? error.message : "Coba lagi sebentar.",
    color: "red",
  });
};
const iconSize = 19;
const crossfadeRuntimeAvailable = true;
const isMusicVideo=(item:Item)=>/MUSIC_VIDEO_TYPE_(OMV|UGC)|official.?video|user.?generated.?video/i.test(item.musicVideoType||"");
function appendCatalogItems(existing:Item[],incoming:Item[]){
  const key=(item:Item)=>`${item.kind}:${item.id}:${item.setVideoId}`;
  const seen=new Set(existing.filter(item=>item.setVideoId).map(key));
  return [...existing,...incoming.filter(item=>{
    if(!item.setVideoId)return true;
    const identity=key(item);if(seen.has(identity))return false;seen.add(identity);return true;
  })];
}
function parseCodec(mime?: string) {
  if (!mime) return "Tidak tersedia";
  const match = mime.match(/codecs="?([^",;]+)"?/i);
  if (match) {
    const c = match[1].toLowerCase();
    if (c.includes("opus")) return "Opus";
    if (c.includes("mp4a") || c.includes("aac")) return "AAC";
    if (c.includes("flac")) return "FLAC";
    return match[1];
  }
  if (mime.includes("webm")) return "Opus (WebM)";
  if (mime.includes("mp4") || mime.includes("m4a")) return "AAC (MP4)";
  return mime.split(";")[0] || "Tidak diketahui";
}

export function Cover({ item, size = 48 }: { item?: Item; size?: number }) {
  const [src,setSrc]=useState("");
  useEffect(()=>{if(!item?.thumbnail){setSrc("");return}let url:string|undefined;const controller=new AbortController();try{const original=new URL(item.thumbnail);if(original.protocol!=="https:"||!["ytimg.com","googleusercontent.com","ggpht.com","mzstatic.com"].some(d=>original.hostname===d||original.hostname.endsWith(`.${d}`))){setSrc(item.thumbnail);return}fetch(`/api/image?url=${encodeURIComponent(original.toString())}`,{headers:{"X-YTM-Client":"desktop"},signal:controller.signal}).then(r=>{if(!r.ok)throw new Error(`Image cache HTTP ${r.status}`);return r.blob()}).then(blob=>{url=URL.createObjectURL(blob);setSrc(url)}).catch(()=>{if(!controller.signal.aborted)setSrc("")})}catch{setSrc("")}return()=>{controller.abort();if(url)URL.revokeObjectURL(url)}},[item?.thumbnail]);
  return item?.thumbnail&&src ? (
    <img
      className={`cover ${item.kind === "artist" ? "artist-cover" : ""}`}
      width={size}
      height={size}
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={(e) => {
        e.currentTarget.style.visibility = "hidden";
      }}
    />
  ) : (
    <div
      className="cover cover-placeholder"
      style={{ width: size, height: size }}
    >
      <Music2 size={Math.min(size / 2, 30)} />
    </div>
  );
}
function IconButton({
  label,
  children,
  active,
  ...props
}: {
  label: string;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <Tooltip label={label} withArrow>
      <ActionIcon
        aria-label={label}
        aria-pressed={active}
        variant={active ? "light" : "subtle"}
        color={active ? "red" : "gray"}
        size="lg"
        {...props}
      >
        {children}
      </ActionIcon>
    </Tooltip>
  );
}

function FullPlayerView({item,queue,index,position,seek,onBack,onPick,onFullscreen,reduceMotion,language}:{item:Item;queue:Item[];index:number;position:number;seek:(seconds:number)=>void;onBack:()=>void;onPick:(index:number)=>void;onFullscreen:()=>void;reduceMotion:boolean;language:string}) {
  return <section className="full-player-screen" aria-label={language === "en" ? "Full player" : "Pemutar penuh"}>
    <Button variant="subtle" leftSection={<ChevronLeft size={18}/>} onClick={onBack}>{t(language,"backBrowse")}</Button>
    <div className="full-player-stage"><div className="full-art"><Cover item={item} size={320}/></div><div className="full-copy"><Text size="sm" c="dimmed">{t(language,"nowPlaying").toLocaleUpperCase()}</Text><h2>{item.title}</h2><p>{item.artist}</p><Text size="sm" c="dimmed">{item.album||t(language,"albumUnavailable")}</Text><Text size="sm">{[item.releaseDate||item.year,item.viewCount!=null?`${t(language,"views")}: ${item.viewCount.toLocaleString()}`:"",item.likeCount!=null?`${t(language,"likes")}: ${item.likeCount.toLocaleString()}`:"",item.commentCount!=null?`${t(language,"comments")}: ${item.commentCount.toLocaleString()}`:""].filter(Boolean).join(" · ")}</Text><Button variant="light" onClick={onFullscreen}>{t(language,"fullscreen")}</Button></div><Tabs defaultValue="next" className="full-player-tabs"><Tabs.List><Tabs.Tab value="next">{t(language,"upNext")}</Tabs.Tab><Tabs.Tab value="lyrics">{t(language,"lyrics")}</Tabs.Tab></Tabs.List><Tabs.Panel value="next"><div className="full-up-next">{queue.slice(index+1).length?queue.slice(index+1).map((entry,i)=><button key={`${entry.id}-${i}`} onClick={()=>onPick(index+1+i)}><Cover item={entry} size={42}/><span><strong>{entry.title}</strong><small>{entry.artist}</small></span></button>):<Text size="sm" c="dimmed">{t(language,"noUpcoming")}</Text>}</div></Tabs.Panel><Tabs.Panel value="lyrics"><LyricsPanel item={item} position={position} seek={seek} reduceMotion={reduceMotion} language={language}/></Tabs.Panel></Tabs></div>
  </section>;
}

export default function App() {
  const [state, setState] = useState<PlayerState>(defaults);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [view, setView] = useState<View>(initialView);
  const [back, setBack] = useState<View[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  const catalogRequest=useRef<AbortController|null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [search, setSearch] = useState("");
  const [suggestions,setSuggestions]=useState<string[]>([]),[searchHistory,setSearchHistory]=useState<string[]>([]),[replayEvents,setReplayEvents]=useState<ListeningEvent[]>([]),[replayPeriod,setReplayPeriod]=useState<Period>("month"),[cacheInfo,setCacheInfo]=useState<{audio:{usedBytes:number;maxBytes:number};images:{usedBytes:number;maxBytes:number}}|null>(null),[cachedItems,setCachedItems]=useState<Array<{id:string;itag:number;title:string;artist:string;bytes:number;length:number;complete:boolean}>>([]),[sortBy,setSortBy]=useState("title"),[layout,setLayout]=useState("list");
  const searchSuggestionGeneration=useRef(0);
  const [reload, setReload] = useState(0);
  const [settings, setSettings] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [replayOpen,setReplayOpen]=useState(false);
  const [playlistAction,setPlaylistAction]=useState<PlaylistAction|null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [focusedFull, setFocusedFull] = useState(false);
  const [features, setFeatures] = useState<Features>(defaultFeatures);
  const [artworkResult,setArtworkResult]=useState<{albumArtworkUrl?:string;colors?:unknown}|null>(null);
  const [accountSwitching,setAccountSwitching]=useState(false),[accountGeneration,setAccountGeneration]=useState(0);
  const canEditAccount=!!status?.google.connected&&!status?.google.expired&&!accountSwitching;
  const [albumSaved,setAlbumSaved]=useState<Record<string,boolean>>({});
  const albumAccount=`${accountGeneration}:${status?.google.name||""}:${canEditAccount}`;
  const albumAccountRef=useRef(albumAccount);albumAccountRef.current=albumAccount;
  useEffect(()=>setAlbumSaved({}),[albumAccount]);
  useEffect(()=>{if(!page)return;setAlbumSaved(previous=>{
    const next={...previous};for(const item of page.items)if(item.kind==="album"&&typeof item.librarySaved==="boolean")delete next[item.id];return next;
  })},[page]);
  useEffect(()=>setPlaylistAction(null),[accountGeneration,status?.google.name]);
  const [login, setLogin] = useState(false);
  const [loginStarted, setLoginStarted] = useState(false);
  const [busy, setBusy] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [playlistTarget, setPlaylistTarget] = useState<Item | null>(null);
  const [playlistID, setPlaylistID] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<Item[]>([]);
  const [libraryTab, setLibraryTab] = useState("playlists");
  const [playing, setPlaying] = useState(false);
  const [nativeMode, setNativeMode] = useState(() => localStorage.getItem("ytmusic.native-exclusive") === "true");
  const [nativeStatus, setNativeStatus] = useState<NativeAudioStatus | null>(null);
  const [resolving, setResolving] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [seekPreview, setSeekPreview] = useState<number | null>(null);
  const [activeSlot, setActiveSlot] = useState(0);
  const [preloadedID, setPreloadedID] = useState("");
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [stream, setStream] = useState<StreamInfo | null>(null);
  const [playError, setPlayError] = useState("");
  const [info, setInfo] = useState(false);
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
  const fade = useRef<Fade|null>(null);
  const crossfadePending = useRef("");
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const radioRetryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const radioGeneration = useRef(0);
  const failedAttempt = useRef(-1);
  const latest = useRef(state);
  latest.current = state;
  const statusRef = useRef(status);
  statusRef.current = status;
  const positionRef = useRef(position);
  positionRef.current = position;
  const resumePosition = useRef(0);
  const intent = useRef(false);
  const [playbackRequested, setPlaybackRequested] = useState(false);
  const mediaActions = useRef<Partial<Record<MediaSessionAction, MediaSessionActionHandler>>>({});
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
  const dragIndex = useRef(-1);
  const saveChain = useRef(Promise.resolve());
  const nativeMediaChain = useRef(Promise.resolve());
  const googleFinishing = useRef(false);
  const googleOpening = useRef(false);
  const loginOpen = useRef(login);
  loginOpen.current = login;
  const current = state.queue[state.index];
  const following = state.queue[nextQueueIndex(state, true)];
  const audioPrepared = useRef(new Set<string>());
  const [audioPreparationRevision,setAudioPreparationRevision]=useState(0);
  const preparationKey = (item:Item) => `${accountGeneration}:${item.id}`;
  const needsAudioPreparation = (item?:Item) => !!item && features.musicOnly && isMusicVideo(item) && !audioPrepared.current.has(preparationKey(item));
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
    if (nativeModeRef.current) return nativeStatusRef.current?.position ?? positionRef.current;
    if (gapless.current) return gapless.current.position();
    if (audio.current && audio.current.readyState >= 1) return audio.current.currentTime;
    return positionRef.current;
  }
  function playbackDuration() {
    if (nativeModeRef.current) return nativeStatusRef.current?.duration ?? duration ?? currentRef.current?.duration ?? 0;
    return gapless.current?.duration() ?? audio.current?.duration ?? currentRef.current?.duration ?? 0;
  }
  function seekPlayback(value: number) {
    if (nativeModeRef.current) {
      void seekNativeAudio(value).then(updateNativeStatus).catch(fail);
      return;
    }
    if (gapless.current) {
      if (!gapless.current.seek(value)) fallbackStream("unbuffered-seek", value);
    }
    else if (audio.current) audio.current.currentTime = value;
  }
  function releaseGapless() {
    gapless.current?.destroy();
    gapless.current = null;
    gaplessHandoff.current = false;
  }
  function cancelFade(){const f=fade.current;if(!f)return;f.cancel();f.from.volume=latest.current.volume;f.to.pause();f.to.volume=latest.current.volume;fade.current=null;}
  function startCrossfade(){const p=preloaded.current,duration=features.crossfadeSeconds;if(nativeModeRef.current||!intent.current||!duration||!p||p.id!==following?.id||p.quality!==state.quality)return false;if(fade.current)return true;const from=audio.current,to=slots.current[p.slot];if(!from||!to||to.readyState<3||!Number.isFinite(from.duration)||from.duration-from.currentTime>duration+.15)return false;const remaining=Math.max(50,(from.duration-from.currentTime)*1000);to.currentTime=0;to.volume=0;const generationAtStart=generation.current;const f:Fade={from,to,started:performance.now(),duration:Math.min(duration*1000,remaining),fromVolume:latest.current.volume,toVolume:latest.current.volume,cancel:()=>{}};let frame=0;const step=(now:number)=>{if(fade.current!==f||generationAtStart!==generation.current||!intent.current)return;if(ramp(f,now)){fade.current=null;const endedID=playID.current;const endedPosition=from.currentTime;if(endedID&&endedID!=="starting")endReport.current=api("playback/tick",{id:endedID,position:endedPosition,playing:false}).then(()=>{}).catch(()=>{});audio.current=to;from.pause();from.volume=latest.current.volume;to.volume=latest.current.volume;activeSlotRef.current=p.slot;setActiveSlot(p.slot);sourceID.current=p.id;playID.current="";crossfadePending.current=p.id;preloaded.current=null;setPreloadedID("");setStream(p.info);setDuration(p.info.duration);setState(s=>({...s,index:nextQueueIndex(s,true),position:0}));positionRef.current=0;setPosition(0);return}frame=requestAnimationFrame(step)};f.cancel=()=>cancelAnimationFrame(frame);fade.current=f;void to.play().then(()=>{if((fade.current!==f||!intent.current||generationAtStart!==generation.current)&&audio.current!==to)to.pause()}).catch(()=>{if(fade.current===f)cancelFade()});frame=requestAnimationFrame(step);return true;}
  function fallbackStream(reason = "queue-changed", restorePosition?: number) {
    const g = gapless.current;
    if (!g || g.media !== audio.current) return;
    const { info } = g.current;
    const position = restorePosition ?? g.position();
    releaseGapless();
    resumePosition.current = position;
    const media = audio.current!;
    media.dataset.gaplessFallback = reason;
    media.src = info.url;
    media.load();
    setStream({ ...info });
    if (intent.current) void media.play().catch((e) => handlePlayRejection(e, generation.current));
  }
  function advanceGapless(manual = false) {
    const g = gapless.current;
    const s = latest.current;
    const targetIndex = nextQueueIndex(s, !manual);
    const item = s.queue[targetIndex];
    if (!g?.following || !item || item.id !== g.following.id || !intent.current) return false;
    radioGeneration.current++;
    if (radioRetryTimer.current) clearTimeout(radioRetryTimer.current);
    const endedID = playID.current;
    const endedPosition = g.duration();
    if (manual) g.media.currentTime = g.following.start;
    if (!g.advance(item.id)) return false;
    if (endedID && endedID !== "starting")
      endReport.current = api("playback/tick", {
        id: endedID, position: manual ? positionRef.current : endedPosition, playing: false,
      }).then(() => {}).catch(() => {});
    gaplessHandoff.current = true;
    generation.current++;
    retry.current = 0;
    playID.current = "";
    positionRef.current = g.position();
    setPosition(positionRef.current);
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
      setPosition(restored.position);
      if (result.cleanupWarning)
        notifications.show({
          title: "Login berhasil",
          message: result.cleanupWarning,
          color: "yellow",
        });
      await refreshStatus();
      setAccountSwitching(false);
      setAccountGeneration((n)=>n+1);
      setLoginStarted(false);
      setLogin(false);
      setReload((n) => n + 1);
      notifications.show({
        title: "Google terhubung",
        message: "Koleksi akun siap dimuat.",
        color: "green",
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
    setAccountGeneration((n)=>n+1);
    void api("google/cancel", {}).catch(fail);
  }
  function switchGoogleAccount(){setAccountSwitching(true);setAccountGeneration((n)=>n+1);setSettings(false);setLogin(true)}
  useEffect(() => {
    if (login && !loginStarted && location.hostname === "wails.localhost")
      void perform("google-start", openGoogleLogin);
  }, [login]);
  useEffect(() => {
    if (!login || !loginStarted) return;
    const timer = setInterval(() => {
      void finishGoogleLogin(true);
    }, 2500);
    return () => clearInterval(timer);
  }, [login, loginStarted]);
  function navigate(next: View) {
    setBack((previous) => [...previous, view]);
    setView(next);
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
          setPosition(saved.position);
          positionRef.current = saved.position;
          setStatus(s);
          setReady(true);
        }
      })
      .catch(fail);
    return () => {
      cancelled = true;
    };
  }, []);
  useEffect(()=>{api<Features>("preferences").then(value=>{if(value?.version===1)setFeatures({...defaultFeatures,...value})}).catch(()=>{});},[]);
  useEffect(()=>{if(!current){setArtworkResult(null);return}const c=new AbortController();const q=new URLSearchParams({id:current.id,title:current.title,artist:current.artist,album:current.album||"",duration:String(current.duration||0),kind:current.kind,thumbnail:current.thumbnail||""});api<{result?:{albumArtworkUrl?:string;colors?:unknown}}>(`artwork?${q}`,undefined,undefined,c.signal).then(v=>{if(!c.signal.aborted)setArtworkResult(v.result||null)}).catch(()=>{if(!c.signal.aborted)setArtworkResult(null)});return()=>c.abort()},[current?.id,current?.title,current?.artist,current?.album,current?.duration,current?.thumbnail,current?.kind]);
  useEffect(()=>{const c=new AbortController();api<string[]>("search-history",undefined,undefined,c.signal).then(v=>setSearchHistory(Array.isArray(v)?v:[])).catch(()=>{});return()=>c.abort()},[]);
  useEffect(()=>{const q=search.trim(),generation=++searchSuggestionGeneration.current;if(q.length<2){setSuggestions([]);return}const c=new AbortController();const timer=setTimeout(()=>api<string[]>(`suggest?q=${encodeURIComponent(q)}`,undefined,undefined,c.signal).then(v=>{if(generation===searchSuggestionGeneration.current&&!c.signal.aborted)setSuggestions(Array.isArray(v)?v:[])}).catch(()=>{}),250);return()=>{clearTimeout(timer);c.abort()}},[search]);
  useEffect(()=>{if(replayOpen)void api<{events:ListeningEvent[]}>('listening').then(v=>setReplayEvents(v.events||[])).catch(fail)},[replayOpen]);
  useEffect(()=>{if(settings){void api<typeof cacheInfo>('cache').then(v=>{if(v?.audio)setCacheInfo(v)}).catch(()=>{});void api<{items:Array<{id:string;itag:number;title:string;artist:string;bytes:number;length:number;complete:boolean}>}>('cache/items').then(v=>setCachedItems(v.items||[])).catch(()=>setCachedItems([]))}},[settings]);
  function updateFeatures(patch: Partial<Features>) {
    const next={...defaultFeatures,...features,...patch};setFeatures(next);
    if(patch.playerMode)setFocusedFull(patch.playerMode==="full");
    void api("preferences",next,"PUT").catch(fail);
  }
  useEffect(()=>{document.documentElement.lang=features.language;},[features.language]);
  useEffect(()=>{
    const source=artworkResult?.albumArtworkUrl||current?.thumbnail;if(!source)return;
    let blobURL="";const controller=new AbortController();const img=new Image();img.referrerPolicy="no-referrer";
    try{const u=new URL(source);if(["ytimg.com","googleusercontent.com","ggpht.com","mzstatic.com"].some(d=>u.hostname===d||u.hostname.endsWith(`.${d}`)))void fetch(`/api/image?url=${encodeURIComponent(source)}`,{headers:{"X-YTM-Client":"desktop"},signal:controller.signal}).then(r=>r.ok?r.blob():Promise.reject()).then(b=>{blobURL=URL.createObjectURL(b);img.src=blobURL}).catch(()=>{}) ;else img.src=source}catch{img.src=source}
    img.onload=()=>{try{const canvas=document.createElement("canvas");canvas.width=canvas.height=12;const ctx=canvas.getContext("2d");if(!ctx)return;ctx.drawImage(img,0,0,12,12);const pixels=ctx.getImageData(0,0,12,12).data;let r=0,g=0,b=0,n=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]<180)continue;r+=pixels[i];g+=pixels[i+1];b+=pixels[i+2];n++}if(n){document.documentElement.style.setProperty("--art-color",`rgb(${Math.round(r/n)},${Math.round(g/n)},${Math.round(b/n)})`);}}catch{document.documentElement.style.removeProperty("--art-color")}};
    img.onerror=()=>document.documentElement.style.removeProperty("--art-color");
    return()=>{controller.abort();if(blobURL)URL.revokeObjectURL(blobURL)};
  },[current?.thumbnail,artworkResult?.albumArtworkUrl]);
  function toggleFullscreen(){
    if(document.fullscreenElement){void document.exitFullscreen();setFullscreen(false);return}
    void document.documentElement.requestFullscreen().then(()=>setFullscreen(true)).catch(()=>setFullscreen(false));
  }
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
    const generation = ++likeLookupGeneration.current;
    if (!current?.id || !status?.google.connected) return;
    const controller = new AbortController();
    const id = current.id;
    const revision = likeRevision.current;
    api<{ liked: boolean; known: boolean }>(`like?id=${encodeURIComponent(id)}`, undefined, undefined, controller.signal)
      .then((result) => {
        if (result.known && !controller.signal.aborted && generation === likeLookupGeneration.current && revision === likeRevision.current)
          setLikes((s) => ({ ...s, [id]: result.liked }));
      })
      .catch(() => {});
    return () => { likeLookupGeneration.current++; controller.abort(); };
  }, [current?.id, status?.google.connected, status?.google.name, accountGeneration]);
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => {
      void refreshStatus().catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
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
      if (intent.current && audio.current?.ended && retry.current === 0 && sourceID.current === currentRef.current?.id) void next(true);
      else if (intent.current) setNonce((n) => n + 1);
    };
    const onOffline = () => {
      setOnline(false);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    catalogRequest.current=controller;
    setPage(null);
    setPageError("");
    setLoading(true);
    let path: string;
    if (view.type === "search")
      path = `search?q=${encodeURIComponent(view.query ?? "")}&kind=${view.kind ?? ""}`;
    else path = `browse?id=${encodeURIComponent(view.id ?? "FEmusic_home")}${view.params?`&params=${encodeURIComponent(view.params)}`:""}`;
    if (view.type === "library" && !status?.google.connected) {
      setLoading(false);
      return;
    }
    api<Page>(path, undefined, undefined, controller.signal)
      .then(value=>{if(!controller.signal.aborted&&catalogRequest.current===controller)setPage(value)})
      .catch((e) => {
        if (e.name !== "AbortError") setPageError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [view, reload, status?.google.connected, accountGeneration]);
  useEffect(() => {
    if (fade.current) cancelFade();
    if (audio.current) audio.current.volume = state.volume;
    if (preloaded.current) { const spare=slots.current[preloaded.current.slot]; if(spare)spare.volume=state.volume; }
    if (nativeModeRef.current && nativeStatusRef.current && nativeStatusRef.current.state !== "stopped" && nativeStatusRef.current.state !== "ended")
      void setNativeAudioVolume(state.volume).then(updateNativeStatus).catch(fail);
  }, [state.volume]);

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
    radioGeneration.current++;
    setFocusedFull(features.playerMode==="full");
    if (radioRetryTimer.current) clearTimeout(radioRetryTimer.current);
    retry.current = 0;
    consecutiveFailures.current = 0;
    requestPlayback(true);
    positionRef.current = 0;
    setPosition(0);
    setState((previous) => {
      if (!mix) return replaceQueue(previous, context, item);
      const mixed = shuffleUpcoming({ ...previous, queue: context.filter(x => x.kind === "song").map(({ shuffleOrder: _order, ...song }) => song), index: -1, position: 0 }, true);
      if (!mixed.queue.length) return previous;
      return replaceQueue({ ...previous, shuffle: true }, mixed.queue, mixed.queue[0]);
    });
    setNonce((n) => n + 1);
  }
  function pickQueue(index: number) {
    cancelFade();
    setFocusedFull(features.playerMode==="full");
    radioGeneration.current++;
    if (radioRetryTimer.current) clearTimeout(radioRetryTimer.current);
    requestPlayback(true);
    retry.current = 0;
    positionRef.current = 0;
    setPosition(0);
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
        const additions = selectRecommendations(radio.items, latest.current.queue, sessionSeen.current);
        if (additions.length) {
          additions.forEach(item => sessionSeen.current.add(item.id));
          setState((previous) => {
            if (token !== radioGeneration.current || previous.queue[previous.index]?.id !== sourceId || previous.index + 1 < previous.queue.length) return previous;
            return { ...previous, queue: [...previous.queue, ...additions], index: previous.queue.length, position: 0 };
          });
          positionRef.current = 0;
          setPosition(0);
          retry.current = 0;
          return;
        }
      } catch (e) {
        if (!intent.current || token !== radioGeneration.current || currentRef.current?.id !== sourceId) return;
        setServiceWarning("Layanan musik belum dapat diakses. Lagu berikutnya akan dicoba lagi; audio yang sudah tersimpan dalam buffer tetap dapat diputar.");
        if (attempt < 3) radioRetryTimer.current = setTimeout(() => {
          if (intent.current && token === radioGeneration.current && currentRef.current?.id === sourceId) void next(natural, attempt + 1);
        }, 1000 * 2 ** attempt);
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
      setPosition(0);
    } else if (latest.current.index > 0) pickQueue(latest.current.index - 1);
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
      positionRef.current = resume;
      setPosition(resume);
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
    positionRef.current = resume;
    setPosition(resume);
    if (shouldResume) setNonce((n) => n + 1);
  }
  function pausePlayback() {
    cancelFade();
    requestPlayback(false);
    radioGeneration.current++;
    if (radioRetryTimer.current) clearTimeout(radioRetryTimer.current);
    if (playID.current === "starting") playID.current = "";
    audio.current?.pause();
    for(const media of slots.current)if(media&&media!==audio.current)media.pause();
    generation.current++;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    setResolving(false);
    setBuffering(false);
    if (nativeModeRef.current) void (nativeStartPending.current?.then(() => nativeAudioControl("pause")) ?? nativeAudioControl("pause")).then(updateNativeStatus).catch(fail);
    persist();
  }
  function stopPlayback() {
    cancelFade();
    const id=playID.current;
    if(id&&id!=="starting")endReport.current=api("playback/tick",{id,position:playbackPosition(),playing:false}).then(()=>{}).catch(()=>{});
    generation.current++;
    requestPlayback(false);
    if (nativeModeRef.current) void stopNativeSession().then(updateNativeStatus).catch(fail);
    playID.current="";
    for(const media of slots.current){if(media){media.pause();if(media===audio.current&&media.readyState>=1)media.currentTime=0}}
    setPlaying(false);setBuffering(false);setResolving(false);positionRef.current=0;setPosition(0);persist();
  }
  function playPlayback() {
    const a = audio.current;
    if (!currentRef.current) return;
    setFocusedFull(features.playerMode==="full");
    requestPlayback(true);
    retry.current = 0;
    if (nativeModeRef.current) {
      const native = nativeStatusRef.current;
      if (native?.state === "paused") void nativeAudioControl("resume").then(updateNativeStatus).catch(fail);
      else if (!native || native.state === "stopped" || native.state === "ended" || native.state === "error") setNonce((n) => n + 1);
      return;
    }
    if (!a) return;
    if (sourceID.current === currentRef.current.id && a.src && !a.error)
      a.play().catch((e) => handlePlayRejection(e, generation.current));
    else if (!resolving) setNonce((n) => n + 1);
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
        )
          setNonce((n) => n + 1);
      }, delay);
      return;
    }
    setServiceWarning("Lagu yang dipilih belum dapat dimuat. Pemutaran akan dicoba lagi saat koneksi kembali atau kamu memilih coba lagi.");
  }
  useEffect(() => {
    if (!ready || !playbackRequested) return;
    const items=[current,following].filter((item):item is Item=>needsAudioPreparation(item));
    const unique=[...new Map(items.map(item=>[item.id,item])).values()];
    if(!unique.length)return;
    const controller=new AbortController();
    const preparingCurrent=needsAudioPreparation(current);
    void Promise.all(unique.map(async item=>{
      try{
        const result=await api<{item:Item}>("playback/prepare",item,undefined,controller.signal);
        return {original:item,item:{...result.item,queueSource:item.queueSource,recommended:item.recommended,shuffleOrder:item.shuffleOrder}};
      }catch{return {original:item,item}}
    })).then(results=>{
      if(controller.signal.aborted)return;
      results.forEach(({original})=>audioPrepared.current.add(preparationKey(original)));
      setAudioPreparationRevision(value=>value+1);
      setState(previous=>({...previous,queue:previous.queue.map(item=>{
        const result=results.find(value=>value.original.id===item.id);
        return result&&result.item.id!==item.id?{...result.item,queueSource:item.queueSource,recommended:item.recommended,shuffleOrder:item.shuffleOrder}:item;
      })}));
      if(preparingCurrent)setNonce(value=>value+1);
    });
    return()=>controller.abort();
  },[ready,playbackRequested,current?.id,following?.id,features.musicOnly,accountGeneration]);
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
      setPosition(0);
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
        setDuration(selected.duration);
      }
      return;
    }
    if(needsAudioPreparation(selected)){
      releaseGapless();
      preloadAbort.current?.abort();
      preloaded.current=null;setPreloadedID("");
      if(playID.current&&playID.current!=="starting")
        endReport.current=api("playback/tick",{id:playID.current,position:positionRef.current,playing:false}).then(()=>{}).catch(()=>{});
      playID.current="";sourceID.current="";setStream(null);
      for(const media of slots.current){if(media){media.pause();media.removeAttribute("src");media.load()}}
      if(nativeMode&&nativeStatusRef.current?.state==="playing")preparationPause.current=nativeAudioControl("pause").catch(fail);
      setResolving(true);setBuffering(true);
      return;
    }
    if (nativeMode) {
      releaseGapless();
      preloadAbort.current?.abort();
      preloaded.current = null;
      setPreloadedID("");
      const preserveReport = nativeHandoff.current;
      nativeHandoff.current = false;
      const ticket = preserveReport ? generation.current : ++generation.current;
      const controller = new AbortController();
      if (!preserveReport && playID.current && playID.current !== "starting") {
        endReport.current = api("playback/tick", { id: playID.current, position: positionRef.current, playing: false }).then(() => {}).catch(() => {});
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
      setDuration(selected.duration);
      setResolving(true);
      setBuffering(true);
      setPlayError("");
      const startPos = resumePosition.current > 0 ? resumePosition.current : positionRef.current;
      resumePosition.current = 0;
      const starting = preparationPause.current.then(()=>{
        if(controller.signal.aborted)throw new DOMException("Playback cancelled","AbortError");
        return startNativeAudio(selected.id, latest.current.quality, startPos, controller.signal);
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
          void setNativeAudioVolume(latest.current.volume).then(updateNativeStatus).catch(fail);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted || ticket !== generation.current) return;
          const message = error instanceof Error ? error.message : "Exclusive output tidak dapat dimulai.";
          updateNativeStatus({ state: "error", outputMode: "exclusive", fallback: "shared-webview-available", input: "loopback relay", output: "PCM16 stereo 48000 Hz", resampled: true, position: positionRef.current, duration: selected.duration, volume: latest.current.volume, volumeMode: "software PCM gain", seekMode: "decode from relay start; discard to target", error: message });
          setResolving(false);
          setBuffering(false);
          setPlaying(false);
          requestPlayback(false);
          setPlayError(message);
        })
        .finally(() => { if (nativeStartPending.current === starting) nativeStartPending.current = null; });
      return () => controller.abort();
    }
    if (gaplessHandoff.current && gapless.current?.current.id === selected.id) {
      gaplessHandoff.current = false;
      sourceID.current = selected.id;
      setStream(gapless.current.current.info);
      setDuration(gapless.current.duration());
      setResolving(false);
      setBuffering(false);
      setPlayError("");
      void onPlaying();
      return;
    }
    if (crossfadePending.current === selected.id && sourceID.current === selected.id) {
      crossfadePending.current = "";
      positionRef.current = a.currentTime;
      setPosition(a.currentTime);
      setResolving(false);
      setBuffering(false);
      setPlayError("");
      void onPlaying();
      return;
    }
    releaseGapless();
    const ticket = ++generation.current;
    const controller = new AbortController();
    setSeekPreview(null);
    resumePosition.current = positionRef.current;
    a.pause();
    if (!nativeHandoff.current) playID.current = "";
    nativeHandoff.current = false;
    sourceID.current = "";
    setStream(null);
    setResolving(true);
    setBuffering(true);
    setPlayError("");
    function adopt(info: StreamInfo, slot: number, reuse: boolean) {
      if (ticket !== generation.current || !intent.current) return;
      const target = slots.current[slot];
      if (!target) return;
      activeSlotRef.current = slot;
      audio.current = target;
      setActiveSlot(slot);
      sourceID.current = selected.id;
      target.volume = latest.current.volume;
      setStream(info);
      setDuration(info.duration || selected.duration);
      setResolving(false);
      if (GaplessStream.supported(info) && features.crossfadeSeconds===0) {
        delete target.dataset.gaplessFallback;
        gapless.current = new GaplessStream(target, selected.id, info, fallbackStream);
        target.src = gapless.current.url;
        target.load();
      } else if (!reuse) {
        target.src = info.url;
        target.load();
      } else if (target.readyState >= 1) {
        const resume = resumePosition.current;
        resumePosition.current = 0;
        if (resume > 0 && resume < target.duration - 1)
          target.currentTime = resume;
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
        if (e.name !== "AbortError" && ticket === generation.current)
          playbackFailure(e.message, ticket, false);
      })
      .finally(() => {
        if (ticket === generation.current) setResolving(false);
      });
    return () => {
      controller.abort();
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [current, nonce, ready, nativeMode, features.musicOnly, accountGeneration]);

  // Extend an exhausted radio queue before the last song ends, so its first
  // recommendation can enter the same preload/continuous-buffer path.
  useEffect(() => {
    if (!ready || !current || following || !state.autoplay || !stream || !intent.current) return;
    const controller = new AbortController();
    const id = current.id;
    const token = radioGeneration.current;
    api<Page>(`radio?id=${encodeURIComponent(id)}`, undefined, undefined, controller.signal)
      .then((radio) => {
        if (controller.signal.aborted || !intent.current || token !== radioGeneration.current) return;
        const snapshot = latest.current;
        if (!snapshot.autoplay || snapshot.queue[snapshot.index]?.id !== id || snapshot.index + 1 < snapshot.queue.length) return;
        const additions = selectRecommendations(radio.items, snapshot.queue, sessionSeen.current);
        additions.forEach(item => sessionSeen.current.add(item.id));
        setServiceWarning("");
        setState((previous) => {
          if (!previous.autoplay || previous.queue[previous.index]?.id !== id || previous.index + 1 < previous.queue.length) return previous;
          return additions.length ? { ...previous, queue: [...previous.queue, ...additions] } : previous;
        });
      }).catch(() => {
        if (!controller.signal.aborted && intent.current)
          setServiceWarning("Layanan musik belum dapat diakses. Audio yang sudah tersimpan dalam buffer tetap dapat diputar; lagu berikutnya akan dicoba lagi saat diperlukan.");
      });
    return () => controller.abort();
  }, [ready, current?.id, following?.id, state.autoplay, state.repeat, stream]);

  useEffect(() => {
    if (nativeMode || needsAudioPreparation(following)) return;
    if (gapless.current?.following && gapless.current.following.id !== following?.id)
      fallbackStream();
    if (
      !ready ||
      !following ||
      !current ||
      !stream ||
      sourceID.current !== current.id ||
      (!gapless.current && audio.current?.src !== new URL(stream.url, location.href).href)
    )
      return;
    if (
      gapless.current?.following?.id === following.id ||
      preloaded.current?.id === following.id &&
      preloaded.current.quality === state.quality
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
      .then((info) => {
        if (controller.signal.aborted || slot === activeSlotRef.current) return;
        const g = gapless.current;
        if (g?.canAppend(info) && features.crossfadeSeconds===0) {
          // Manual Next can reuse the resolved ticket even while the bounded
          // continuous buffer is still finishing the current track.
          preloaded.current = { id: following.id, quality: state.quality, info, slot, created: Date.now() };
          void g.prepare(following.id, info, controller.signal, () => {
            if (!controller.signal.aborted && gapless.current === g)
              setPreloadedID(following.id);
          });
          return;
        }
        preloaded.current = {
          id: following.id,
          quality: state.quality,
          info,
          slot,
          created: Date.now(),
        };
        media.preload = "auto";
        media.src = info.url;
        media.load();
      })
      .catch(() => {
        /* A failed background preload never changes active playback. */
      });
    return () => controller.abort();
  }, [following?.id, current?.id, state.index, state.repeat, state.quality, stream, ready, nonce, nativeMode,features.musicOnly,accountGeneration,audioPreparationRevision]);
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
      if (preloaded.current?.slot === slot && media.readyState >= 3)
        setPreloadedID(preloaded.current.id);
      return;
    }
    if (media.readyState >= 3 && !media.seeking) setBuffering(false);
    if (intent.current && media.paused && !media.error)
      void media
        .play()
        .catch((e) => handlePlayRejection(e, generation.current));
  }
  function commitSeek(value: number) {
    cancelFade();
    setSeekPreview(null);
    setPosition(value);
    positionRef.current = value;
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
      if (playID.current !== "starting")
        await api("playback/tick", {id:playID.current,position:playbackPosition(),playing:true}).catch(()=>{});
      return;
    }
    if (!currentRef.current) return;
    playID.current = "starting";
    const item = {
      ...currentRef.current,
      duration: Math.round(
        playbackDuration() || currentRef.current.duration,
      ),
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
      if (nativeModeRef.current && native && playID.current && playID.current !== "starting") {
        api("playback/tick", { id: playID.current, position: native.position, playing: native.state === "playing" }).catch(() => {});
        return;
      }
      const a = audio.current;
      if (a && playID.current && playID.current !== "starting")
        api("playback/tick", {
          id: playID.current,
          position: playbackPosition(),
          playing: !a.paused && !a.ended && a.readyState >= 3,
        }).catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!nativeMode) return;
    const timer = setInterval(() => {
      const polledSource=sourceID.current;
      void nativeAudioStatus().then((value) => {
        if(nativeStartPending.current||!polledSource||polledSource!==sourceID.current||polledSource!==currentRef.current?.id)return;
        updateNativeStatus(value);
        positionRef.current = value.position;
        setPosition(value.position);
        if (value.duration > 0) setDuration(value.duration);
        setPlaying(value.state === "playing");
        setBuffering(value.state === "starting");
        if (value.state === "playing" || value.state === "starting") {
          nativeEndedTrack.current = "";
        }
        if (value.state === "playing" && intent.current && playID.current !== "starting" && !playID.current) void onPlaying();
        if (value.state === "error") {
          requestPlayback(false);
          setPlayError(value.error || "Exclusive output berhenti.");
        }
        if (value.state === "ended" && currentRef.current && nativeEndedTrack.current !== currentRef.current.id) {
          nativeEndedTrack.current = currentRef.current.id;
          const id = playID.current;
          if (id && id !== "starting") endReport.current = api("playback/tick", { id, position: value.position, playing: false }).then(() => {}).catch(() => {});
          playID.current = "";
          requestPlayback(true);
          void next(true);
        }
      }).catch(() => {});
    }, 250);
    return () => clearInterval(timer);
  }, [nativeMode]);
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    if (current)
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artist,
        album: current.album ?? "",
        artwork: current.thumbnail ? [{ src: current.thumbnail }] : [],
      });
    else navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, [current, playing]);
  useEffect(() => {
    if (!ready) return;
    const snapshot={title:current?.title??"",artist:current?.artist??"",hasTrack:!!current,playing,
      canNext:!!current&&(state.index+1<state.queue.length||state.autoplay),canPrevious:!!current};
    nativeMediaChain.current=nativeMediaChain.current.catch(()=>{}).then(()=>api("native-media",snapshot)).then(()=>{}).catch(()=>{});
  },[ready,current,playing,state.index,state.queue.length,state.autoplay]);
  // Keep handlers installed across renders; dispatch through the latest controls.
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
      if ((audio.current || nativeModeRef.current) && event.seekTime !== undefined)
        commitSeek(event.seekTime);
    },
  };
  useEffect(() => {
    const onCommand=(event:Event)=>{
      const action=(event as CustomEvent<MediaSessionAction>).detail;
      mediaActions.current[action]?.({action});
    };
    window.addEventListener("ytm-media-command",onCommand);
    return ()=>window.removeEventListener("ytm-media-command",onCommand);
  },[]);
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const actions = ["play", "pause", "stop", "previoustrack", "nexttrack", "seekto"] as const;
    for (const action of actions)
      navigator.mediaSession.setActionHandler(action, (details) => mediaActions.current[action]?.(details));
    return () => {
      for (const action of actions)
        navigator.mediaSession.setActionHandler(action, null);
    };
  }, []);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.closest(
          'input,textarea,[contenteditable="true"],[role="dialog"]',
        )
      )
        return;
      if (e.code === "Space" && !target.closest('button,[role="button"]')) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [playing, current]);

  function add(item: Item, nextItem: boolean) {
    setState((s) => addQueue(s, item, nextItem));
    notifications.show({
      message: nextItem
        ? "Ditambahkan setelah lagu ini"
        : "Ditambahkan ke antrean",
      color: "gray",
      autoClose: 1800,
    });
  }
  function remove(index: number) {
    if (index === latest.current.index) {
      positionRef.current = 0;
      setPosition(0);
    }
    setState((s) => removeQueue(s, index));
  }
  async function like(item: Item) {
    likeRevision.current++;
    await perform("like", async () => {
      const checked = await api<{ liked: boolean; known: boolean }>(`like?id=${encodeURIComponent(item.id)}`);
      if (!checked.known) throw new Error("Status like belum dapat diperiksa. Coba lagi sebentar.");
      const liked = !checked.liked;
      await api("like", { id: item.id, liked });
      setLikes((s) => ({ ...s, [item.id]: liked }));
      notifications.show({
        message: liked ? "Lagu disukai di akun Google" : "Like dihapus",
        color: "gray",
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
  function trackMenu(item: Item, index?: number) {
    const albumIsSaved=albumSaved[item.id]??item.librarySaved;
    const albumBrowseID=item.browseId?.startsWith("MPRE")?item.browseId:item.id.startsWith("MPRE")?item.id:undefined;
    const changeAlbum=(saved:boolean)=>void perform("album-library",async()=>{
      const account=albumAccountRef.current;
      const result=await api<{accepted:boolean;confirmed:boolean;saved?:boolean}>("album/library",{...(item.playlistId?{playlistId:item.playlistId}:{}),...(albumBrowseID?{browseId:albumBrowseID}:{}),saved});
      if(account!==albumAccountRef.current)return;
      if(result.confirmed&&typeof result.saved==="boolean"){
        const value=result.saved;setAlbumSaved(previous=>({...previous,[item.id]:value}));
        notifications.show({message:t(features.language,value?"albumSaved":"albumRemoved"),color:"gray"});
      }else notifications.show({message:t(features.language,"albumUnconfirmed"),color:"yellow"});
      setReload(value=>value+1);
    });
    const editablePlaylistID=item.playlistId||(item.browseId?.startsWith("VL")?item.browseId:"");
    const playlistItems = page?.items ?? [];
    const occurrence = item.setVideoId ? playlistItems.findIndex(x => x.setVideoId === item.setVideoId) : -1;
    const playlistContext = index===undefined && view.type==="browse" && view.id?.startsWith("VL") && view.id !== "VLLM" && !!item.setVideoId && occurrence >= 0;
    const previousOccurrence=playlistItems[occurrence-1]?.setVideoId;
    const nextOccurrence=playlistItems[occurrence+1]?.setVideoId;
    const successor=playlistItems[occurrence+2]?.setVideoId;
    const downKnown=!!nextOccurrence&&(!!successor||occurrence+2===playlistItems.length&&!page?.continuation);
    const reorder = (beforeSetVideoId: string) => void perform("playlist-reorder", async () => {
      await api("playlist/reorder", { playlistId: view.id, setVideoId: item.setVideoId, beforeSetVideoId });
      setReload(n => n + 1);
    });
    return (
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <ActionIcon
            aria-label={`Menu ${item.title}`}
            variant="subtle"
            color="gray"
          >
            <Ellipsis size={19} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {item.kind==="playlist"&&editablePlaylistID&&<><Menu.Item disabled={!canEditAccount} onClick={()=>setPlaylistAction({kind:"edit",id:editablePlaylistID,title:item.title})}>{t(features.language,"editPlaylist")}</Menu.Item><Menu.Item disabled={!canEditAccount} color="red" onClick={()=>setPlaylistAction({kind:"delete",id:editablePlaylistID,title:item.title})}>{t(features.language,"deletePlaylist")}</Menu.Item><Menu.Divider/></>}
          {item.kind==="album"&&<>{albumIsSaved!==true&&<Menu.Item disabled={!canEditAccount||busy==="album-library"||!item.playlistId&&!albumBrowseID} onClick={()=>changeAlbum(true)}>{t(features.language,"saveAlbum")}</Menu.Item>}{albumIsSaved!==false&&<Menu.Item disabled={!canEditAccount||busy==="album-library"||!item.playlistId&&!albumBrowseID} onClick={()=>changeAlbum(false)}>{t(features.language,"removeAlbum")}</Menu.Item>}</>}
          {item.kind === "song" && (
            <>
              <Menu.Item
                leftSection={<ListMusic size={16} />}
                onClick={() => add(item, true)}
              >
                Putar berikutnya
              </Menu.Item>
              <Menu.Item
                leftSection={<ListEnd size={16} />}
                onClick={() => add(item, false)}
              >
                Tambahkan ke antrean
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item
                disabled={!status?.google.connected}
                leftSection={<Heart size={16} />}
                onClick={() => void like(item)}
              >
                {(likes[item.id] ?? item.liked) ? "Hapus like" : "Sukai lagu"}
              </Menu.Item>
              <Menu.Item
                disabled={!status?.google.connected}
                leftSection={<Plus size={16} />}
                onClick={() => void choosePlaylist(item)}
              >
                Tambahkan ke playlist
              </Menu.Item>
              {item.setVideoId &&
                view.id?.startsWith("VL") &&
                view.id !== "VLLM" &&
                index === undefined && (
                  <Menu.Item
                    color="red"
                    disabled={!status?.google.connected}
                    leftSection={<Trash2 size={16} />}
                    onClick={() =>
                      void perform("playlist-remove", async () => {
                        await api("playlist/remove", {
                          playlistId: view.id,
                          videoId: item.id,
                          setVideoId: item.setVideoId,
                        });
                        setReload((n) => n + 1);
                        notifications.show({
                          message: "Lagu dihapus dari playlist",
                          color: "gray",
                        });
                      })
                    }
                  >
                    Hapus dari playlist
                  </Menu.Item>
                )}
              {playlistContext && <><Menu.Divider/><Menu.Item leftSection={<ArrowUp size={16}/>} disabled={!previousOccurrence||!canEditAccount||busy==="playlist-reorder"} onClick={()=>previousOccurrence&&reorder(previousOccurrence)}>{t(features.language,"playlistMoveUp")}</Menu.Item><Menu.Item leftSection={<ArrowDown size={16}/>} title={!downKnown&&page?.continuation?t(features.language,"loadPlaylistOrder"):undefined} disabled={!downKnown||!canEditAccount||busy==="playlist-reorder"} onClick={()=>downKnown&&reorder(successor||"")}>{t(features.language,"playlistMoveDown")}</Menu.Item></>}
            </>
          )}
          {index !== undefined && (
            <>
              <Menu.Divider />
              <Menu.Item
                leftSection={<ArrowUp size={16} />}
                disabled={index === 0}
                onClick={() => setState((s) => moveQueue(s, index, index - 1))}
              >
                Pindah ke atas
              </Menu.Item>
              <Menu.Item
                leftSection={<ArrowDown size={16} />}
                disabled={index === state.queue.length - 1}
                onClick={() => setState((s) => moveQueue(s, index, index + 1))}
              >
                Pindah ke bawah
              </Menu.Item>
              <Menu.Item
                color="red"
                leftSection={<Trash2 size={16} />}
                onClick={() => remove(index)}
              >
                Hapus dari antrean
              </Menu.Item>
            </>
          )}
        </Menu.Dropdown>
      </Menu>
    );
  }
  function visibleCatalogItems(items: Item[]) {
    const visible=items.filter(item=>!features.hideVideos||!isMusicVideo(item));
    if(view.type!=="library")return visible;
    const value=(item:Item)=>sortBy==="artist"?item.artist:sortBy==="album"?item.album||"":item.title;
    return visible.sort((a,b)=>value(a).localeCompare(value(b)));
  }
  function renderRows(items: Item[]) {
    items=visibleCatalogItems(items);
    return (
      <div className="track-table">
        <div className="table-head">
          <span>#</span>
          <span>Judul</span>
          <span className="album-column">Jenis</span>
          <span>Durasi</span>
          <span />
        </div>
        {items.map((item, i) => (
          <div
            className={`track-row ${current?.id === item.id ? "is-current" : ""}`}
            key={`${item.kind}-${item.id}-${i}`}
          >
            <button
              className="row-number"
              aria-label={`Putar ${item.title}`}
              onClick={() => begin(item, items)}
            >
              {current?.id === item.id && playing ? (
                <AudioLines size={17} />
              ) : (
                <>
                  <span>{i + 1}</span>
                  <Play size={15} className="row-play" />
                </>
              )}
            </button>
            <button
              className="track-identity"
              onClick={() => begin(item, items)}
            >
              <Cover item={item} size={42} />
              <span>
                <strong>{item.title}</strong>
                <small>{[item.artist||"YouTube Music",item.album,item.releaseDate||item.year,item.viewCount!=null?`${t(features.language,"views")} ${item.viewCount.toLocaleString()}`:"",item.likeCount!=null?`${t(features.language,"likes")} ${item.likeCount.toLocaleString()}`:"",item.commentCount!=null?`${t(features.language,"comments")} ${item.commentCount.toLocaleString()}`:""].filter(Boolean).join(" · ")}</small>
              </span>
            </button>
            <span className="album-column type-label">
              {
                {
                  song: "Lagu",
                  album: "Album",
                  artist: "Artis",
                  playlist: "Playlist",
                }[item.kind]
              }
            </span>
            <span className="track-duration">
              {item.duration ? time(item.duration) : "—"}
            </span>
            {trackMenu(item)}
          </div>
        ))}
      </div>
    );
  }

  function renderCards(items: Item[], context: Item[]) {
    return items.map((item, i) => (
      <article className="music-card" key={`${item.id}-${i}`}>
        <button className="cover-button" aria-label={`${item.kind === "song" ? "Putar" : "Buka"} ${item.title}`} onClick={() => begin(item, context)}>
          <Cover item={item} size={208} />
          <span className="cover-play"><Play size={23} fill="currentColor" /></span>
        </button>
        <div className="card-copy">
          <button onClick={() => begin(item, context)}>{item.title}</button>
          {trackMenu(item)}
        </div>
        <p>{item.artist || { song: "Lagu", album: "Album", artist: "Artis", playlist: "Playlist" }[item.kind]}</p>
      </article>
    ));
  }
  const isArtist=view.type==="browse"&&(view.kind==="artist"||view.id?.startsWith("UC"));
  const isCollection = view.type === "browse"&&!isArtist;
  return (
    <div className={`app-shell ${state.queueOpen ? "" : "queue-closed"} player-${features.playerMode} theme-${features.theme} ${features.reduceMotion?"reduce-motion":""} font-${features.font}`}>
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
            if (Number.isFinite(playbackDuration())) setDuration(playbackDuration());
            const restore = resumePosition.current;
            resumePosition.current = 0;
            if (restore > 0 && restore < playbackDuration() - 1)
              seekPlayback(restore);
          }}
          onTimeUpdate={(event) => {
            if (event.currentTarget !== audio.current) return;
            const a = audio.current;
            if (!a) return;
            if(crossfadeRuntimeAvailable&&features.crossfadeSeconds>0&&startCrossfade())return;
            const g = gapless.current;
            if (g?.following && a.currentTime >= g.following.start) {
              if (advanceGapless()) return;
              // The queue changed before React's preload cleanup ran.
              fallbackStream();
            }
            setPosition(playbackPosition());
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
            if (event.currentTarget === audio.current && intent.current)
              setBuffering(true);
          }}
          onStalled={(event) => {
            if (
              event.currentTarget === audio.current &&
              intent.current &&
              event.currentTarget.readyState < 3
            )
              setBuffering(true);
          }}
          onSeeking={(event) => {
            if (event.currentTarget === audio.current && intent.current)
              setBuffering(true);
          }}
          onSeeked={(event) => {
            if (event.currentTarget === audio.current) {
              setBuffering(
                intent.current && event.currentTarget.readyState < 3,
              );
              if (event.currentTarget.readyState >= 3)
                canPlay(event.currentTarget, slot);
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
            if (gapless.current) { fallbackStream(`media-error:${code}`); return; }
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
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-symbol">
            <Play size={18} fill="currentColor" />
          </span>
          <span>
            Music<span className="brand-desktop">DESKTOP</span>
          </span>
        </div>
        <nav aria-label="Navigasi utama">
          {[
            { type: "home", title: playerText(features.language,"home"), id: "FEmusic_home", icon: Home },
            {
              type: "explore",
              title: playerText(features.language,"explore"),
              id: "FEmusic_explore",
              icon: Compass,
            },
            {
              type: "library",
              title: playerText(features.language,"library"),
              id: "FEmusic_liked_playlists",
              icon: Library,
            },
          ].map((link) => (
            <button
              key={link.type}
              className={`nav-link ${view.type === link.type ? "selected" : ""}`}
              onClick={() =>
                navigate({
                  type: link.type as View["type"],
                  title: link.title,
                  id: link.id,
                })
              }
            >
              <link.icon size={20} />
              <span>{link.title}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-section">
          <span>Koleksi kamu</span>
          <IconButton
            label="Buka Library"
            onClick={() =>
              navigate({
                type: "library",
                title: "Library",
                id: "FEmusic_liked_playlists",
              })
            }
          >
            <ChevronRight size={16} />
          </IconButton>
        </div>
        <button
          className="collection-link"
          onClick={() =>
            navigate({ type: "browse", title: "Lagu yang disukai", id: "VLLM" })
          }
        >
          <span className="liked-tile">
            <Heart size={19} />
          </span>
          <span>
            <strong>Lagu yang disukai</strong>
            <small>Dari akun Google</small>
          </span>
        </button>
        <AccountPins enabled={!!status?.google.connected&&!accountSwitching} accountIdentity={`${status?.google.name||""}:${accountGeneration}`} play={(item,context)=>begin(item,context)}/>
        <div className="sidebar-spacer" />
        <button className="nav-link" onClick={() => setSettings(true)}>
          <Settings size={20} />
          {t(features.language,"settings")}
        </button>
        <button
          className="account-button"
          onClick={() =>
            status?.google.connected ? setSettings(true) : setLogin(true)
          }
        >
          <Avatar
            size={32}
            radius="xl"
            color={status?.google.connected ? "red" : "gray"}
          >
            {status?.google.name?.charAt(0) || <LogIn size={17} />}
          </Avatar>
          <span>
            <strong>{status?.google.name || "Masuk Google"}</strong>
            <small>
              {status?.google.connected
                ? "Akun terhubung"
                : "Hubungkan musikmu"}
            </small>
          </span>
          <ChevronRight size={16} />
        </button>
      </aside>
      <header className="topbar">
        <div className="topbar-search">
        <Group gap={2}>
          <IconButton
            label="Kembali"
            disabled={!back.length}
            onClick={() => {
              const previous = back[back.length - 1];
              setBack((s) => s.slice(0, -1));
              if (previous) setView(previous);
            }}
          >
            <ChevronLeft size={21} />
          </IconButton>
        </Group>
        <form
          className="search-form"
          onSubmit={(e) => {
            e.preventDefault();
            searchSuggestionGeneration.current++;
            setSuggestions([]);
            if (search.trim())
              navigate({
                type: "search",
                title: "Hasil pencarian",
                query: search.trim(),
                kind: "",
              });
            if(search.trim())setSearchHistory(v=>[search.trim(),...v.filter(x=>x!==search.trim())].slice(0,50));
          }}
        >
          <TextInput
            aria-label="Cari musik"
            placeholder="Cari lagu, artis, album, playlist"
            leftSection={<Search size={18} />}
            rightSection={
              search ? (
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label="Bersihkan pencarian"
                  onClick={() => setSearch("")}
                >
                  <X size={16} />
                </ActionIcon>
              ) : null
            }
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
            radius="xl"
            size="md"
          />
        </form>
        {suggestions.length>0&&<div className="search-suggestions" role="listbox">{[...searchHistory.filter(x=>x.toLowerCase().includes(search.toLowerCase())).slice(0,4),...suggestions].slice(0,7).map((item,i)=><button key={`${item}-${i}`} onClick={()=>{searchSuggestionGeneration.current++;setSearch(item);navigate({type:"search",title:"Hasil pencarian",query:item,kind:""});setSuggestions([])}}>{item}</button>)}</div>}
        </div>
        <HeaderClock />
        <div className="topbar-actions">
          <IconButton
            label="Buka Mock UI/UX Lab"
            onClick={() => { window.location.search = "?mock=1"; }}
          >
            <Sparkles size={18} color="var(--accent)" />
          </IconButton>
          <IconButton
            label="Muat ulang"
            onClick={() => setReload((n) => n + 1)}
          >
            <RefreshCw size={18} />
          </IconButton>
          <IconButton
            label={state.queueOpen ? "Tutup antrean" : "Buka antrean"}
            active={state.queueOpen}
            onClick={() => setState((s) => ({ ...s, queueOpen: !s.queueOpen }))}
          >
            <ListMusic size={20} />
          </IconButton>
        </div>
      </header>
      <main className="main-content">
        {!online && (
          <Alert color="yellow" icon={<AlertCircle size={17} />} mb="md">
            Koneksi terputus. Musik akan dicoba lagi setelah koneksi kembali
            jika belum kamu pause.
          </Alert>
        )}
        {online && serviceWarning && <Alert color="yellow" icon={<AlertCircle size={17} />} mb="md" role="alert">{serviceWarning}</Alert>}
        {current&&features.playerMode==="full"&&focusedFull?<FullPlayerView item={artworkResult?.albumArtworkUrl?{...current,thumbnail:artworkResult.albumArtworkUrl}:current} queue={state.queue} index={state.index} position={position} seek={seekPlayback} onBack={()=>setFocusedFull(false)} onPick={pickQueue} onFullscreen={toggleFullscreen} reduceMotion={features.reduceMotion} language={features.language}/>:<>
        {current&&features.playerMode==="full"&&<Button className="reopen-full-player" onClick={()=>setFocusedFull(true)}>Buka pemutar penuh · {current.title}</Button>}
        <div className="page-heading">
          <div>
            <h1>
              {view.type === "home"
                ? status?.google.connected
                  ? `Musik untukmu`
                  : "Temukan alunan berikutnya."
                : view.title}
            </h1>
            <p>
              {view.type === "home"
                ? status?.google.connected
                  ? `Selamat datang, ${status.google.name}.`
                  : "Mulai dari yang kamu suka. Sisanya, biarkan mengalir."
                : view.type === "search"
                  ? `Hasil untuk “${view.query}”`
                  : view.type === "library"
                    ? "Semua yang kamu simpan, dalam satu tempat."
                    : view.type === "explore"
                      ? "Keluar sejenak dari putaran yang sama."
                      : "Pilih lagu untuk mulai mendengarkan."}
            </p>
          </div>
          {isCollection && page?.items.some((i) => i.kind === "song") && (
            <Group gap="xs">
            <Button
              leftSection={<Play size={16} fill="currentColor" />}
              onClick={() => {
                const first = page.items.find((i) => i.kind === "song");
                if (first) begin(first, page.items);
              }}
            >
              Putar
            </Button>
            <Button variant="light" color="gray" leftSection={<Shuffle size={16} />}
              onClick={() => {
                const first = page.items.find(i => i.kind === "song");
                if (first) begin(first, page.items, true);
              }}>Putar acak</Button>
            </Group>
          )}
          {view.type==="library"&&libraryTab==="playlists"&&<Button disabled={!canEditAccount} onClick={()=>setPlaylistAction({kind:"create"})}>{t(features.language,"createPlaylist")}</Button>}
          {view.type==="library"&&<Group><Select aria-label="Urutkan koleksi" data={[{value:"title",label:"Judul"},{value:"artist",label:"Artis"},{value:"album",label:"Album"}]} value={sortBy} onChange={v=>v&&setSortBy(v)}/><Select aria-label="Tata letak koleksi" data={[{value:"list",label:"Daftar"},{value:"grid",label:"Grid"}]} value={layout} onChange={v=>v&&setLayout(v)}/></Group>}
        </div>
        {view.type === "home" && !status?.google.connected && (
          <section className="connect-banner">
            <div className="connect-mark">
              <Disc3 size={37} strokeWidth={1.3} />
            </div>
            <div>
              <h2>Musikmu, tetap terhubung.</h2>
              <p>
                Masuk untuk rekomendasi personal, playlist, dan lagu yang kamu
                sukai.
              </p>
            </div>
            <Button
              color="dark"
              variant="white"
              leftSection={<LogIn size={16} />}
              onClick={() => setLogin(true)}
            >
              Masuk Google
            </Button>
          </section>
        )}
        {view.type === "search" && (
          <SegmentedControl
            className="search-filters"
            value={view.kind || ""}
            onChange={(kind) => setView((s) => ({ ...s, kind }))}
            data={[
              { label: "Semua", value: "" },
              { label: "Lagu", value: "song" },
              { label: "Album", value: "album" },
              { label: "Artis", value: "artist" },
              { label: "Playlist", value: "playlist" },
            ]}
          />
        )}
        {view.type === "library" && (
          <Tabs
            value={libraryTab}
            onChange={(value) => {
              const tab = value || "playlists";
              setLibraryTab(tab);
              const ids: Record<string, string> = {
                playlists: "FEmusic_liked_playlists",
                songs: "VLLM",
                albums: "FEmusic_liked_albums",
                artists: "FEmusic_library_corpus_track_artists",
              };
              setView((s) => ({ ...s, id: ids[tab] }));
            }}
          >
            <Tabs.List>
              <Tabs.Tab value="playlists">Playlist</Tabs.Tab>
              <Tabs.Tab value="songs">Lagu disukai</Tabs.Tab>
              <Tabs.Tab value="albums">Album</Tabs.Tab>
              <Tabs.Tab value="artists">Artis</Tabs.Tab>
            </Tabs.List>
          </Tabs>
        )}
        {loading ? (
          <div className="loading-state">
            <Loader color="gray" size="sm" />
            <Text c="dimmed" size="sm">
              Mengambil musik…
            </Text>
            <div className="skeleton-row">
              {[0, 1, 2, 3].map((n) => (
                <div className="skeleton-cover" key={n} />
              ))}
            </div>
          </div>
        ) : pageError ? (
          <div className="empty-state">
            <AlertCircle size={36} strokeWidth={1.3} />
            <h2>Musik belum bisa dimuat</h2>
            <p>{pageError}</p>
            <Button
              variant="light"
              color="gray"
              leftSection={<RefreshCw size={16} />}
              onClick={() => setReload((n) => n + 1)}
            >
              Coba lagi
            </Button>
          </div>
        ) : view.type === "library" && !status?.google.connected ? (
          <div className="empty-state">
            <Library size={40} strokeWidth={1.2} />
            <h2>Library milikmu ada di sini</h2>
            <p>
              Hubungkan akun Google untuk membuka koleksi yang sudah kamu
              simpan.
            </p>
            <Button onClick={() => setLogin(true)}>Masuk Google</Button>
          </div>
        ) : page && !page.items.length&&!page.shelves.some(shelf=>shelf.browseId) ? (
          <div className="empty-state">
            <Search size={38} strokeWidth={1.2} />
            <h2>
              {view.type === "search"
                ? "Belum menemukan yang cocok"
                : "Belum ada musik yang ditampilkan"}
            </h2>
            <p>
              {view.type === "search"
                ? "Coba judul, nama artis, atau kategori lain."
                : "Coba muat ulang atau cari musik lewat kolom pencarian."}
            </p>
            <Button
              variant="subtle"
              color="gray"
              onClick={() => setReload((n) => n + 1)}
            >
              Muat ulang
            </Button>
          </div>
        ) : page &&
          (view.type === "search" ||
            isCollection ||
            (view.type === "library" && libraryTab === "songs")) ? (
          renderRows(page.items)
        ) : (
          page?.shelves.filter(shelf=>view.type!=="home"||!features.hiddenShelves.includes(shelf.title)).map((shelf, index) => {const visibleItems=visibleCatalogItems(shelf.items);if(!visibleItems.length&&!shelf.browseId)return null;return view.type === "home" ? (
            <ShelfCarousel key={`${shelf.title}-${index}`} title={shelf.title} count={visibleItems.length}>
              {renderCards(visibleItems, visibleItems)}
            </ShelfCarousel>
          ) : (
            <section className="music-section" key={`${shelf.title}-${index}`}>
              <div className="section-heading">
                <h2>{shelf.title}</h2>
                <span>{shelf.items.length} pilihan</span>{shelf.browseId&&<Button variant="subtle" size="xs" aria-label={`Lihat semua ${shelf.title}`} onClick={()=>navigate({type:"browse",id:shelf.browseId,title:shelf.title,params:shelf.params})}>Lihat semua</Button>}
              </div>
              {isArtist&&visibleItems.length>0&&visibleItems.every(item=>item.kind==="song")?renderRows(visibleItems):<div className={`music-grid ${view.type==="library"?`library-${layout}`:""}`}>{renderCards(visibleItems, visibleItems)}</div>}
            </section>
          )})
        )}
        {page?.continuation &&
          ["search", "browse", "library"].includes(view.type) && (
            <Group justify="center" mt="xl">
              <Button
                variant="light"
                color="gray"
                loading={busy === "more"}
                onClick={() =>
                  void perform("more", async () => {
                    const token = page.continuation!;
                    const owner=catalogRequest.current;
                    if(!owner||owner.signal.aborted)return;
                    let continuation:Page;
                    try{continuation = await api<Page>(
                      `continue?endpoint=${view.type === "search" ? "search" : "browse"}&token=${encodeURIComponent(token)}`,
                      undefined,undefined,owner.signal,
                    )}catch(error){if(owner.signal.aborted||catalogRequest.current!==owner)return;throw error}
                    setPage((previous) =>
                      !owner.signal.aborted&&catalogRequest.current===owner&&previous?.continuation === token
                        ? {
                            ...previous,
                            continuation: continuation.continuation,
                            items: appendCatalogItems(previous.items,continuation.items),
                            shelves: [
                              ...previous.shelves,
                              ...continuation.shelves,
                            ],
                          }
                        : previous,
                    );
                  })
                }
              >
                Muat lebih banyak
              </Button>
            </Group>
          )}
        <footer className="content-footer">
          YouTube Music Desktop<span>Ruang dengar pribadi.</span>
        </footer>
        </>}
      </main>
      {state.queueOpen && (
        <aside className="queue-panel" aria-label="Antrean pemutaran">
          <div className="queue-heading">
            <h2>{features.playerMode==="compact"?"Now Playing":"Up next"}</h2>
            <Badge color="gray" variant="light" size="sm">
              {state.queue.length}
            </Badge>
            <IconButton
              label="Tutup antrean"
              onClick={() => setState((s) => ({ ...s, queueOpen: false }))}
            >
              <X size={17} />
            </IconButton>
          </div>
          <div className="queue-scroll">
            {features.playerMode==="compact"&&current&&<section className="compact-now-playing"><Cover item={current} size={220}/><h2>{current.title}</h2><p>{current.artist}</p><Button onClick={()=>setLyricsOpen(true)}>Lyrics</Button><h3>Up next</h3>{state.queue.slice(state.index+1,state.index+4).map((item,i)=><div className="compact-next" key={`${item.id}-${i}`}><Cover item={item} size={42}/>{item.title}</div>)}</section>}
            {features.playerMode==="compact"?null:<>
            {current && (
              <>
                <div className="queue-label">Sedang diputar</div>
                <div className="now-playing-item">
                  <Cover item={current} size={48} />
                  <div>
                    <strong>{current.title}</strong>
                    <small>{current.artist}</small>
                  </div>
                  {playing && <AudioLines size={18} color="var(--accent)" />}
                </div>
              </>
            )}
            <div className="queue-label">
              <span>
                {state.queue.length ? "Urutan pemutaran" : "Belum ada lagu"}
              </span>
              {state.queue.length > 0 && (
                <button
                  onClick={() => {
                    requestPlayback(false);
                    audio.current?.pause();
                    setState((s) => ({
                      ...s,
                      queue: [],
                      index: -1,
                      position: 0,
                    }));
                  }}
                >
                  Bersihkan
                </button>
              )}
            </div>
            {!state.queue.length ? (
              <div className="queue-empty">
                <ListMusic size={37} strokeWidth={1.1} />
                <p>Lagu pilihanmu akan muncul di sini.</p>
                <span>Gunakan menu lagu untuk mengatur giliran.</span>
              </div>
            ) : (
              state.queue.map((item, index) => (
                <div
                  className={`queue-item ${index === state.index ? "queue-active" : ""}`}
                  key={`${item.id}-${index}`}
                  draggable
                  onDragStart={(e) => {
                    dragIndex.current = index;
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    setState((s) => moveQueue(s, dragIndex.current, index));
                    dragIndex.current = -1;
                  }}
                >
                  <GripVertical className="drag-handle" size={13} />
                  <button
                    className="queue-song"
                    onClick={() => pickQueue(index)}
                  >
                    <Cover item={item} size={38} />
                    <span>
                      <strong>{item.title}</strong>
                      <small>
                        {preloadedID === item.id && index === state.index + 1
                          ? "Siap diputar · "
                          : ""}
                        {item.recommended ? "Rekomendasi · " : ""}
                        {item.artist}
                      </small>
                    </span>
                  </button>
                  {trackMenu(item, index)}
                </div>
              ))
            )}
            </>}
          </div>
          <div className="autoplay-setting">
            <div>
              <strong>Autoplay</strong>
              <small>Lanjutkan dengan musik serupa</small>
            </div>
            <Switch
              aria-label="Autoplay"
              checked={state.autoplay}
              onChange={(e) => {
                const checked = e.currentTarget.checked;
                setState((s) => ({ ...s, autoplay: checked }));
              }}
              size="sm"
            />
          </div>
        </aside>
      )}
      <footer className="player-bar">
        <div className="player-track">
          <Cover item={current} size={54} />
          <div>
            <strong>{current?.title || "Pilih lagu pertamamu"}</strong>
            <small>{current?.artist || "Musik siap menemani."}</small>
          </div>
          <IconButton
            label={currentLiked ? "Hapus like" : "Sukai lagu"}
            disabled={!current || !status?.google.connected || busy === "like"}
            active={currentLiked}
            onClick={() => {
              if (current) void like(current);
            }}
          >
            <Heart size={18} fill={currentLiked ? "currentColor" : "none"} />
          </IconButton>
        </div>
        <div
          className={`player-center ${buffering || resolving ? "is-buffering" : ""}`}
        >
          <div className="transport">
            <IconButton label="Acak" active={!!state.shuffle} onClick={() => setState(s => shuffleUpcoming(s, !s.shuffle))}>
              <Shuffle size={18} />
            </IconButton>
            <IconButton
              label="Lagu sebelumnya"
              disabled={!current || resolving}
              onClick={previous}
            >
              <SkipBack size={21} fill="currentColor" />
            </IconButton>
            <ActionIcon
              className="main-play"
              aria-label={playbackRequested || playing ? "Pause" : "Putar"}
              size={40}
              radius="xl"
              color="dark"
              variant="white"
              disabled={!current || !ready}
              onClick={toggle}
            >
              {resolving || buffering ? (
                <Loader size={18} color="dark" />
              ) : playbackRequested || playing ? (
                <Pause size={20} fill="currentColor" />
              ) : (
                <Play size={20} fill="currentColor" />
              )}
            </ActionIcon>
            <IconButton
              label="Lagu berikutnya"
              disabled={!current || resolving}
              onClick={() => {
                requestPlayback(true);
                void next();
              }}
            >
              <SkipForward size={21} fill="currentColor" />
            </IconButton>
            <IconButton label={`Repeat: ${state.repeat || "off"}`} active={!!state.repeat && state.repeat !== "off"}
              onClick={() => setState(s => ({ ...s, repeat: !s.repeat || s.repeat === "off" ? "all" : s.repeat === "all" ? "one" : "off" }))}>
              {state.repeat === "one" ? <Repeat1 size={18} /> : <Repeat size={18} />}
            </IconButton>
          </div>
          {(buffering || resolving) && (
            <div className="buffer-status" role="status">
              {resolving ? "Menyiapkan audio…" : "Buffering…"}
            </div>
          )}
          {nativeMode && <Text size="xs" c="dimmed" role="status">Exclusive · PCM 48 kHz · FFmpeg resample · software volume · bukan bit-perfect · posisi {time(nativeStatus?.position ?? position)}{nativeStatus?.state === "error" ? ` · ${nativeStatus.error}` : ""}</Text>}
          {nativeMode && <Text size="xs" c="yellow">Crossfade dinonaktifkan selama exclusive output. Preferensi tetap tersimpan untuk shared playback.</Text>}
          {nativeMode && nativeStatus?.state === "error" && <Button size="xs" variant="light" onClick={() => void setExclusiveOutput(false)}>Lanjutkan di shared output pada {time(nativeStatus.position)}</Button>}
          <div className="seek-row">
            <span>{time(seekPreview ?? position)}</span>
            <Slider
              aria-label="Posisi pemutaran"
              label={time}
              min={0}
              max={Math.max(duration || current?.duration || 0, 1)}
              value={Math.min(
                seekPreview ?? position,
                duration || current?.duration || 1,
              )}
              disabled={!sourceID.current}
              onChange={(value) => {
                setSeekPreview(value);
              }}
              onChangeEnd={commitSeek}
              size="xs"
              color="gray"
            />
            <span>{time(duration || current?.duration || 0)}</span>
          </div>
        </div>
        <div className="player-tools">
          <Switch aria-label="Exclusive output" checked={nativeMode} onChange={(event) => void setExclusiveOutput(event.currentTarget.checked)} size="sm" />
          <IconButton label="Stop" onClick={stopPlayback}><Square size={16} fill="currentColor"/></IconButton>
          <IconButton label="Fullscreen" onClick={toggleFullscreen}><ExternalLink size={17}/></IconButton>
          <IconButton label="Lirik" active={lyricsOpen} onClick={()=>setLyricsOpen(true)}><Music2 size={18}/></IconButton>
          <IconButton
            label="Informasi audio"
            active={info}
            disabled={!current}
            onClick={() => setInfo(true)}
          >
            <Info size={18} />
          </IconButton>
          <IconButton
            label={state.volume === 0 ? "Aktifkan suara" : "Bisukan"}
            onClick={() =>
              setState((s) => ({ ...s, volume: s.volume ? 0 : 0.7 }))
            }
          >
            {state.volume ? <Volume2 size={19} /> : <VolumeX size={19} />}
          </IconButton>
          <Slider
            aria-label="Volume"
            className="volume-slider"
            size="xs"
            color="gray"
            value={state.volume * 100}
            onChange={(value) =>
              setState((s) => ({ ...s, volume: value / 100 }))
            }
            label={(value) => `${Math.round(value)}%`}
          />
        <IconButton label={t(features.language,"settings")} onClick={() => setSettings(true)}>
            <Settings size={18} />
          </IconButton>
        </div>
        {playError && (
          <div className="playback-error" role="alert">
            <AlertCircle size={16} />
            <span>{playError}</span>
            <button
              onClick={() => {
                requestPlayback(true);
                retry.current = 0;
                setNonce((n) => n + 1);
              }}
            >
              Coba lagi
            </button>
            <button
              aria-label="Tutup pesan playback"
              onClick={() => setPlayError("")}
            >
              <X size={16} />
            </button>
          </div>
        )}
      </footer>
      <Modal opened={lyricsOpen} onClose={()=>setLyricsOpen(false)} title={current?.title||t(features.language,"lyrics")} centered size="lg"><LyricsPanel item={current} position={position} seek={seekPlayback} reduceMotion={features.reduceMotion} language={features.language}/></Modal>
      {playlistAction&&canEditAccount&&<PlaylistEditor key={`${accountGeneration}:${playlistAction.kind}`} action={playlistAction} language={features.language} onClose={()=>setPlaylistAction(null)} onSaved={()=>{setPlaylistAction(null);setReload(value=>value+1)}}/>}
      <Modal
        opened={login}
        onClose={closeGoogleLogin}
        title="Hubungkan akun Google"
        centered
        size="md"
      >
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            Masuk melalui halaman Google di jendela aplikasi. Tidak perlu
            membuka browser terpisah.
          </Text>
          <Alert color="gray" icon={<Info size={18} />}>
            Setelah kamu masuk, akun akan diperiksa otomatis dan jendela login
            ditutup. Kamu juga bisa memilih Periksa login.
          </Alert>
          <Button
            leftSection={<ExternalLink size={17} />}
            loading={busy === "google-start"}
            onClick={() => void perform("google-start", openGoogleLogin)}
          >
            {loginStarted ? "Buka kembali login" : "Buka login Google"}
          </Button>
          <Button
            variant="light"
            color="gray"
            disabled={!loginStarted}
            leftSection={<Check size={17} />}
            loading={busy === "google-complete"}
            onClick={() =>
              void perform("google-complete", () => finishGoogleLogin())
            }
          >
            Periksa login
          </Button>
          <Text size="xs" c="dimmed">
            Integrasi akun masih tahap pengujian. Keberhasilan login belum
            membuktikan aktivitas mendengarkan tercatat.
          </Text>
        </Stack>
      </Modal>
      <Modal
        opened={settings}
        onClose={() => setSettings(false)}
        title={t(features.language,"settings")}
        centered
        size="lg"
      >
        <Tabs defaultValue="account">
          <Tabs.List mb="lg">
            <Tabs.Tab value="account">{t(features.language,"account")}</Tabs.Tab>
            <Tabs.Tab value="playback">{t(features.language,"playback")}</Tabs.Tab>
            <Tabs.Tab value="artwork">{t(features.language,"artwork")}</Tabs.Tab>
            <Tabs.Tab value="scrobble">Last.fm</Tabs.Tab>
            <Tabs.Tab value="integrations">{t(features.language,"integrations")}</Tabs.Tab>
            <Tabs.Tab value="library-tools">{t(features.language,"library")}</Tabs.Tab>
            <Tabs.Tab value="replay" onClick={()=>void api<{events:ListeningEvent[]}>('listening').then(v=>setReplayEvents(v.events||[])).catch(fail)}>{t(features.language,"replay")}</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="account">
            <Stack>
              <Group justify="space-between">
                <div>
                  <Text fw={600}>Google</Text>
                  <Text size="sm" c="dimmed">
                    {status?.google.connected
                      ? status.google.name
                      : t(features.language,"signedOut")}
                  </Text>
                </div>
                <Button
                  variant="light"
                  color="gray"
                  onClick={switchGoogleAccount}
                >
                  {status?.google.connected ? t(features.language,"switchAccount") : t(features.language,"signIn")}
                </Button>
              </Group>
              {status?.google.connected && (
                <Button
                  variant="subtle"
                  color="red"
                  leftSection={<LogOut size={16} />}
                  loading={busy === "logout"}
                  onClick={() =>
                    void perform("logout", async () => {
                      setAccountSwitching(true);
                      setAccountGeneration((n)=>n+1);
                      requestPlayback(false);
                      audio.current?.pause();
                      await api("google/logout", {});
                      setState(await api<PlayerState>("state"));
                      setPosition(0);
                      setLikes({});
                      await refreshStatus();
                      setAccountSwitching(false);
                      setView(initialView);
                    })
                  }
                >
                  {t(features.language,"signOutClearQueue")}
                </Button>
              )}
              <Divider />
              <Text size="sm" c="dimmed">
                {t(features.language,"accountSeparation")}
              </Text>
              <Alert
                color="yellow"
                title={t(features.language,"googleActivity")}
                icon={<Info size={17} />}
              >
                {status?.history.message ??
                  t(features.language,"googleActivityUnverified")}
              </Alert>
              <Button
                variant="subtle"
                color="gray"
                onClick={() => void api("quit", {})}
              >
                {t(features.language,"quitApp")}
              </Button>
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="integrations"><IntegrationPanel features={features} update={updateFeatures} language={features.language}/></Tabs.Panel>
          <Tabs.Panel value="artwork"><ArtworkPanel item={current||undefined} features={features} update={updateFeatures} onArtwork={setArtworkResult}/></Tabs.Panel>
          <Tabs.Panel value="playback">
            <Stack>
              <Select label={t(features.language,"appearanceLanguage")} data={[{value:"id",label:"Bahasa Indonesia"},{value:"en",label:"English"}]} value={features.language} onChange={v=>v&&updateFeatures({language:v})}/>
              <Switch label={t(features.language,"hideVideos")} checked={features.hideVideos} onChange={e=>updateFeatures({hideVideos:e.currentTarget.checked})}/>
              <Switch label={t(features.language,"musicOnly")} checked={features.musicOnly} onChange={e=>updateFeatures({musicOnly:e.currentTarget.checked})}/>
              <Text size="sm" fw={600}>{t(features.language,"hiddenShelves")}</Text>
              {Array.from(new Set(page?.shelves.map(s=>s.title)||[])).map(title=><Switch key={title} label={title} checked={!features.hiddenShelves.includes(title)} onChange={e=>updateFeatures({hiddenShelves:e.currentTarget.checked?features.hiddenShelves.filter(v=>v!==title):[...features.hiddenShelves,title]})}/>)}
              <Select label={t(features.language,"playbackMode")} data={[{value:"full",label:t(features.language,"full")},{value:"compact",label:t(features.language,"compact")}]} value={features.playerMode} onChange={v=>{if(v)updateFeatures({playerMode:v as Features["playerMode"]})}} />
              <Switch label={t(features.language,"reduceMotion")} checked={features.reduceMotion} onChange={e=>updateFeatures({reduceMotion:e.currentTarget.checked})}/>
              <Text size="sm">Crossfade: {features.crossfadeSeconds} s</Text><Slider min={0} max={12} step={1} value={features.crossfadeSeconds} onChange={v=>updateFeatures({crossfadeSeconds:v})} thumbLabel="Crossfade" disabled={nativeMode}/>
              <Select label={t(features.language,"theme")} data={[{value:"system",label:t(features.language,"system")},{value:"light",label:t(features.language,"light")},{value:"dark",label:t(features.language,"dark")}]} value={features.theme} onChange={v=>{if(v)updateFeatures({theme:v as Features["theme"]})}}/>
              <Select
                label={t(features.language,"audioQuality")}
                description={t(features.language,"actualQuality")}
                data={[
                  { value: "highest", label: t(features.language,"highestAvailable") },
                  { value: "balanced", label: t(features.language,"balancedQuality") },
                ]}
                value={state.quality}
                onChange={(value) =>
                  setState((s) => ({
                    ...s,
                    quality: value as PlayerState["quality"],
                  }))
                }
              />
              <Switch
                label={t(features.language,"autoplay")}
                description={t(features.language,"autoplayDescription")}
                checked={state.autoplay}
                onChange={(e) => {
                  const checked = e.currentTarget.checked;
                  setState((s) => ({ ...s, autoplay: checked }));
                }}
              />
              <Divider />
              <Text size="sm" fw={600}>{t(features.language,"cache")}</Text>
              <Text size="sm">{t(features.language,"cacheAudio")}: {Math.round(features.audioCacheBytes/1048576)}</Text><Slider min={64} max={4096} step={64} value={Math.round(features.audioCacheBytes/1048576)} onChangeEnd={v=>updateFeatures({audioCacheBytes:v*1048576})} aria-label={t(features.language,"cacheAudio")}/>
              <Text size="sm">{t(features.language,"cacheImages")}: {Math.round(features.imageCacheBytes/1048576)}</Text><Slider min={16} max={1024} step={16} value={Math.round(features.imageCacheBytes/1048576)} onChangeEnd={v=>updateFeatures({imageCacheBytes:v*1048576})} aria-label={t(features.language,"cacheImages")}/>
              <Text size="sm" c="dimmed">
                {t(features.language,"windowsOutputNote")}
              </Text>
              {status?.nativeMedia?.error && <Alert color="yellow" title={t(features.language,"mediaUnavailable")}>{status.nativeMedia.error}</Alert>}
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="scrobble">
            <Stack>
              <Group justify="space-between">
                <div>
                  <Text fw={600}>Last.fm</Text>
                  <Text c="dimmed" size="sm">
                    {status?.lastfm.connected
                      ? `${t(features.language,"connectedAs")} ${status.lastfm.user}`
                      : t(features.language,"lastfmConnectNote")}
                  </Text>
                </div>
                <Badge color={status?.lastfm.connected ? "green" : "gray"}>
                  {status?.lastfm.connected ? t(features.language,"connected") : t(features.language,"signedOut")}
                </Badge>
              </Group>
              {status?.lastfm.connected ? (
                <>
                  <Switch
                    label={t(features.language,"pauseSubmissions")}
                    description={t(features.language,"scrobblePauseDescription")}
                    checked={status.lastfm.paused}
                    onChange={(e) => {
                      const paused = e.currentTarget.checked;
                      void perform("lastfm-pause", async () => {
                        await api("lastfm/pause", { paused });
                        await refreshStatus();
                      });
                    }}
                  />
                </>
              ) : (
                <>
                  {!status?.lastfm.configured && (
                    <>
                      <Text size="sm" c="dimmed">
                        {t(features.language,"lastfmCredentialsNote")}
                      </Text>
                      <TextInput
                        label={t(features.language,"lastfmApiKey")}
                        value={apiKey}
                        onChange={(e) => setApiKey(e.currentTarget.value)}
                        autoComplete="off"
                      />
                      <PasswordInput
                        label={t(features.language,"sharedSecret")}
                        value={apiSecret}
                        onChange={(e) => setApiSecret(e.currentTarget.value)}
                        autoComplete="new-password"
                      />
                      <Button
                        variant="light"
                        color="gray"
                        disabled={!apiKey || !apiSecret}
                        loading={busy === "lastfm-config"}
                        onClick={() =>
                          void perform("lastfm-config", async () => {
                            await api("lastfm/configure", {
                              key: apiKey,
                              secret: apiSecret,
                            });
                            setApiKey("");
                            setApiSecret("");
                            await refreshStatus();
                          })
                        }
                      >
                        {t(features.language,"saveCredentials")}
                      </Button>
                    </>
                  )}
                  <Button
                    disabled={!status?.lastfm.configured}
                    leftSection={<ExternalLink size={17} />}
                    loading={busy === "lastfm-start"}
                    onClick={() =>
                      void perform("lastfm-start", async () => {
                        await api("lastfm/start", {});
                      })
                    }
                  >
                    {t(features.language,"connectLastfm")}
                  </Button>
                  <Button
                    variant="light"
                    color="gray"
                    disabled={!status?.lastfm.configured}
                    loading={busy === "lastfm-complete"}
                    onClick={() =>
                      void perform("lastfm-complete", async () => {
                        await api("lastfm/complete", {});
                        await refreshStatus();
                      })
                    }
                  >
                    {t(features.language,"permissionGranted")}
                  </Button>
                </>
              )}
              {(status?.lastfm.connected||(status?.lastfm.pending||0)>0)&&<>
                <Text size="sm" c="dimmed">{status?.lastfm.pending} {t(features.language,"scrobblesPending")}</Text>
                {!!status?.lastfm.held&&<Alert color="yellow"><Text fw={600}>{status.lastfm.held} {t(features.language,"heldSubmissions")}</Text>{t(features.language,"lastfmHeldNote")}</Alert>}
                <Button variant="subtle" color="red" loading={busy==="lastfm-disconnect"} onClick={()=>void perform("lastfm-disconnect",async()=>{try{await api("lastfm/disconnect",{})}finally{await refreshStatus()}})}>{t(features.language,"lastfmDisconnect")}</Button>
              </>}
              {status?.lastfm.error&&<Alert color="yellow">{status.lastfm.error}</Alert>}
              <Text size="xs" c="dimmed">
                {t(features.language,"scrobbleNote")}
              </Text>
            </Stack>
          </Tabs.Panel>
          <Tabs.Panel value="library-tools"><Stack><Group justify="space-between"><Text>{t(features.language,"history")}</Text><Button size="xs" variant="subtle" onClick={()=>void perform("clear-history",async()=>{await api("search-history",undefined,"DELETE");setSearchHistory([])})}>{t(features.language,"clearHistory")}</Button></Group>{searchHistory.slice(0,10).map((q,i)=><Button key={`${q}-${i}`} variant="subtle" justify="space-between" onClick={()=>{setSearch(q);setSettings(false);navigate({type:"search",title:"Hasil pencarian",query:q,kind:""})}}>{q}</Button>)}<Divider/><Text size="sm">{t(features.language,"cacheAudio")}: {cacheInfo?`${(cacheInfo.audio.usedBytes/1048576).toFixed(1)} / ${(cacheInfo.audio.maxBytes/1048576).toFixed(0)} MiB`:t(features.language,"unavailable")} · {t(features.language,"cacheImages")}: {cacheInfo?`${(cacheInfo.images.usedBytes/1048576).toFixed(1)} / ${(cacheInfo.images.maxBytes/1048576).toFixed(0)} MiB`:t(features.language,"unavailable")}</Text><Group><Button color="red" variant="light" disabled={!cacheInfo?.audio.usedBytes} onClick={()=>void perform("clear-audio-cache",async()=>{await api("cache?namespace=audio",undefined,"DELETE");setCacheInfo({...cacheInfo!,audio:{...cacheInfo!.audio,usedBytes:0}});void api<{items:typeof cachedItems}>("cache/items").then(v=>setCachedItems(v.items||[]))})}>{t(features.language,"clearAudio")}</Button><Button color="red" variant="light" disabled={!cacheInfo?.images.usedBytes} onClick={()=>void perform("clear-image-cache",async()=>{await api("cache?namespace=images",undefined,"DELETE");setCacheInfo({...cacheInfo!,images:{...cacheInfo!.images,usedBytes:0}})})}>{t(features.language,"clearImages")}</Button></Group><Text fw={600}>{t(features.language,"cachedRenditions")}</Text>{cachedItems.length?cachedItems.map(x=><Text size="sm" key={`${x.id}-${x.itag}`}>{x.title} · {x.artist} · {(x.bytes/1048576).toFixed(1)} MiB · {x.complete?"Complete":"Partial"}</Text>):<Text size="sm" c="dimmed">{t(features.language,"noCacheItems")}</Text>}<Button onClick={()=>setReplayOpen(true)}>{t(features.language,"openReplay")}</Button><Button onClick={async()=>{const backup=await api<unknown>("backup");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:"application/json"}));a.download="ytmusic-backup.json";a.click();URL.revokeObjectURL(a.href)}}>{t(features.language,"backup")}</Button><TextInput type="file" accept="application/json" aria-label={t(features.language,"importBackup")} onChange={e=>{const file=e.currentTarget.files?.[0];if(!file)return;if(file.size>5*1024*1024){fail(new Error(t(features.language,"backupTooLarge")));return}void file.text().then(raw=>{const data:unknown=JSON.parse(raw);if(!data||typeof data!=="object"||!("version" in data)||!("state" in data)||!("listeningHistory" in data))throw new Error(t(features.language,"invalidBackup"));if(window.confirm(t(features.language,"restoreBackup")))return api("backup",data).then(()=>location.reload())}).catch(fail)}}/></Stack></Tabs.Panel>
          <Tabs.Panel value="replay"><ReplayView events={replayEvents} period={replayPeriod} onPeriod={setReplayPeriod} genreEnabled={features.genreEnabled} language={features.language} exportCard={()=>{const r=aggregateReplay(replayEvents,replayPeriod);const canvas=document.createElement("canvas");canvas.width=1200;canvas.height=630;const c=canvas.getContext("2d");if(!c)return;c.fillStyle="#161616";c.fillRect(0,0,1200,630);c.fillStyle="#fff";c.font="bold 58px sans-serif";c.fillText("Your Replay",64,100);c.font="30px sans-serif";c.fillText(`${r.plays} plays · ${(r.seconds/3600).toFixed(1)} hours · ${r.unique} tracks`,64,180);c.font="24px sans-serif";r.songs.slice(0,8).forEach((x,i)=>c.fillText(`${i+1}. ${x.name}${x.artist?` · ${x.artist}`:""} · ${x.plays}`,64,250+i*42));const a=document.createElement("a");a.download="replay.png";a.href=canvas.toDataURL("image/png");a.click()}}/></Tabs.Panel>
        </Tabs>
      </Modal>
      <Modal
        opened={info}
        onClose={() => setInfo(false)}
        title="Informasi audio"
        centered
        size="sm"
      >
        <Stack>
          <Text fw={600}>{current?.title ?? "Tidak ada lagu yang aktif"}</Text>
          <div className="audio-detail">
            <span>Sumber</span>
            <strong>{current ? "YouTube Music (relay lokal)" : "Tidak tersedia"}</strong>
          </div>
          <div className="audio-detail">
            <span>Codec</span>
            <strong>{stream?.mime ? parseCodec(stream.mime) : (nativeMode ? "Opus" : "Tidak tersedia")}</strong>
          </div>
          <div className="audio-detail">
            <span>Bitrate</span>
            <strong>{stream?.bitrate ? `${Math.round(stream.bitrate / 1000)} kbps` : (nativeMode ? "Variabel (auto)" : "Tidak tersedia")}</strong>
          </div>
          <div className="audio-detail">
            <span>Sample rate</span>
            <strong>{stream?.sampleRate ? `${stream.sampleRate} Hz` : (nativeMode ? "48000 Hz" : "Tidak tersedia")}</strong>
          </div>
          <div className="audio-detail">
            <span>Channel & Bit depth</span>
            <strong>{stream?.channels ? `${stream.channels} channel · 16-bit` : (nativeMode ? "2 channel · 16-bit PCM" : "Tidak tersedia")}</strong>
          </div>
          <div className="audio-detail">
            <span>Format output</span>
            <strong>{nativeMode ? (nativeStatus?.output || "PCM16 stereo 48000 Hz") : "Shared WebView (sistem mixer)"}</strong>
          </div>
          <div className="audio-detail">
            <span>Exclusive mode</span>
            <strong>{nativeMode ? "Aktif (WASAPI Exclusive)" : "Nonaktif (Shared)"}</strong>
          </div>
          <div className="audio-detail">
            <span>Pemrosesan aktif</span>
            <strong>{nativeMode ? `FFmpeg resample (48 kHz PCM16) · software gain (${Math.round((nativeStatus?.volume ?? state.volume) * 100)}%) · bukan bit-perfect` : `Browser HTMLAudioElement · sistem mixer (${Math.round(state.volume * 100)}%)`}</strong>
          </div>
        </Stack>
      </Modal>
      <Modal
        opened={!!playlistTarget}
        onClose={() => setPlaylistTarget(null)}
        title="Tambahkan ke playlist"
        centered
      >
        <Stack>
          <Text size="sm" c="dimmed">
            {playlistTarget?.title}
          </Text>
          <Select
            label="Playlist akun Google"
            placeholder={
              busy === "playlists" ? "Memuat playlist…" : "Pilih playlist"
            }
            searchable
            data={playlists.map((p) => ({
              value: p.playlistId || p.browseId || p.id,
              label: p.title,
            }))}
            value={playlistID}
            onChange={setPlaylistID}
          />
          <Button
            disabled={!playlistID || !playlistTarget}
            loading={busy === "playlist-add"}
            onClick={() =>
              void perform("playlist-add", async () => {
                await api("playlist/add", {
                  playlistId: playlistID,
                  videoId: playlistTarget?.id,
                });
                setPlaylistTarget(null);
                notifications.show({
                  message: "Lagu ditambahkan ke playlist",
                  color: "green",
                });
              })
            }
          >
            Tambahkan
          </Button>
        </Stack>
      </Modal>
    </div>
  );
}
