export type Item = {
  id: string;
  title: string;
  artist: string;
  artistBrowseId?: string;
  album?: string;
  albumBrowseId?: string;
  thumbnail?: string;
  duration: number;
  kind: "song" | "album" | "artist" | "playlist";
  browseId?: string;
  playlistId?: string;
  setVideoId?: string;
  liked?: boolean;
  librarySaved?: boolean;
  recommended?: boolean;
  shuffleOrder?: number;
  queueSource?: "manual";
  musicVideoType?: string;
  audioCounterpartId?: string;
  pinnedToListenAgain?: boolean;
  releaseDate?: string;
  year?: number;
  viewCount?: number;
  plays?: string;
  likeCount?: number;
  commentCount?: number;
  editable?: boolean;
  canReorder?: boolean;
  canDelete?: boolean;
};

export type Shelf = {
  title: string;
  items: Item[];
  browseId?: string;
  params?: string;
};

export type AlbumMeta = {
  title?: string;
  artist?: string;
  artistBrowseId?: string;
  artistAvatar?: string;
  thumbnail?: string;
  type?: string;
  year?: number;
  trackCount?: number;
  durationText?: string;
  subtitle?: string;
  secondSubtitle?: string;
  description?: string;
  browseId?: string;
  playlistId?: string;
  librarySaved?: boolean;
};

export type Page = {
  title: string;
  shelves: Shelf[];
  items: Item[];
  personal: boolean;
  continuation?: string;
  album?: AlbumMeta;
  editable?: boolean;
  canReorder?: boolean;
  canDelete?: boolean;
};

export type ListenAgainPinsPage = {
  known: boolean;
  items: Item[];
  continuation?: string;
};

export type PlayerState = {
  version: number;
  queue: Item[];
  index: number;
  position: number;
  volume: number;
  autoplay: boolean;
  queueOpen: boolean;
  quality: "highest" | "balanced";
  shuffle?: boolean;
  repeat?: "off" | "all" | "one";
};

export type Status = {
  nativeMedia?: { ready: boolean; error?: string };
  google: { connected: boolean; name: string; expired?: boolean };
  lastfm: {
    configured: boolean;
    connected: boolean;
    user: string;
    paused: boolean;
    pending: number;
    held?: number;
    error?: string;
  };
  integrations?: {
    listenbrainz: {
      configured: boolean;
      paused: boolean;
      pending: number;
      held?: number;
      error?: string;
    };
    discord: { configured: boolean; connected: boolean; error?: string };
    preferences?: {
      listenBrainzEnabled: boolean;
      discordEnabled: boolean;
      discordClientId: string;
      discordActivity: "track" | "artist" | "app";
      discordShowButtons: boolean;
    };
  };
  history: { status: string; message: string };
  version: string;
};

export type StreamInfo = {
  url: string;
  mime: string;
  bitrate: number;
  sampleRate: string;
  channels: number;
  duration: number;
};

export type NativeAudioStatus = {
  state: "starting" | "playing" | "paused" | "stopped" | "ended" | "error";
  outputMode: "exclusive";
  fallback: "shared-webview-available";
  input: string;
  output: "PCM16 stereo 48000 Hz";
  resampled: boolean;
  position: number;
  duration: number;
  volume: number;
  volumeMode: "software PCM gain";
  seekMode: string;
  mime?: string;
  bitrate?: number;
  sampleRate?: string;
  channels?: number;
  error?: string;
};

export type ThemeMode = "system" | "dark" | "oled" | "light";

export type ArtworkColors = {
  background?: string;
  primary?: string;
  secondary?: string;
  key?: string;
  text1?: string;
  text2?: string;
  text3?: string;
  text4?: string;
  [key: string]: string | undefined;
};

export type ArtworkResult = {
  provider?: string;
  albumArtworkUrl?: string;
  artistArtworkUrl?: string;
  artistLogoUrl?: string;
  motionUrl?: string;
  motionFallbackUrl?: string;
  motionStatus?: string;
  releaseDate?: string;
  year?: number;
  genres?: string[];
  colors?: ArtworkColors;
  artistUrl?: string;
};

export type Features = {
  version: number;
  hiddenShelves: string[];
  hideVideos: boolean;
  musicOnly: boolean;
  theme: ThemeMode;
  coverTint?: boolean;
  font: "system" | "sans" | "serif";
  reduceMotion: boolean;
  playerMode: "full" | "compact";
  language: string;
  crossfadeSeconds: number;
  audioCacheBytes: number;
  imageCacheBytes: number;
  scrobbleMinTrackSeconds: number;
  scrobbleMinListenedSeconds: number;
  scrobbleMinPercent: number;
  scrobblePrimaryArtist: boolean;
  listenBrainzEnabled: boolean;
  discordEnabled: boolean;
  discordClientId: string;
  discordActivity: "track" | "artist" | "app";
  discordShowButtons: boolean;
  lyricsProviders: string[];
  lyricsDisabled: Record<string, boolean>;
  lyricsPreferWords: boolean;
  lyricsBlurInactive?: boolean;
  lyricsRomanizeEnabled?: boolean;
  lyricsTranslationEnabled?: boolean;
  lyricsOffsetSeconds: number;
  lyricsTranslationUrl: string;
  lyricsTranslationTarget: string;
  lyricsRomanizationUrl: string;
  lyricsRomanizationLanguage: string;
  artworkProviders: string[];
  artworkDisabled: Record<string, boolean>;
  appleMusicStorefront: string;
  genreEnabled: boolean;
};

export type ListeningEvent = {
  sessionId: string;
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  startedAt: string;
  durationSeconds: number;
};

export const defaultFeatures: Features = {
  version: 1,
  hiddenShelves: [],
  hideVideos: false,
  musicOnly: false,
  theme: "system",
  coverTint: true,
  font: "system",
  reduceMotion: false,
  playerMode: "full",
  language: "id",
  crossfadeSeconds: 0,
  audioCacheBytes: 512 * 1024 * 1024,
  imageCacheBytes: 128 * 1024 * 1024,
  scrobbleMinTrackSeconds: 30,
  scrobbleMinListenedSeconds: 0,
  scrobbleMinPercent: 0,
  scrobblePrimaryArtist: false,
  listenBrainzEnabled: false,
  discordEnabled: false,
  discordClientId: "",
  discordActivity: "track",
  discordShowButtons: false,
  lyricsProviders: ["lrclib", "youtube-music"],
  lyricsDisabled: {},
  lyricsPreferWords: true,
  lyricsBlurInactive: true,
  lyricsRomanizeEnabled: false,
  lyricsTranslationEnabled: false,
  lyricsOffsetSeconds: 0,
  lyricsTranslationUrl: "",
  lyricsTranslationTarget: "id",
  lyricsRomanizationUrl: "",
  lyricsRomanizationLanguage: "",
  artworkProviders: ["apple", "tidal", "spotify"],
  artworkDisabled: { spotify: true },
  appleMusicStorefront: "us",
  genreEnabled: false,
};

export const defaults: PlayerState = {
  version: 1,
  queue: [],
  index: -1,
  position: 0,
  volume: 0.7,
  autoplay: true,
  queueOpen: true,
  quality: "highest",
};
