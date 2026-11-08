export type Item = {
  id: string;
  title: string;
  artist: string;
  album?: string;
  thumbnail?: string;
  duration: number;
  kind: "song" | "album" | "artist" | "playlist";
  browseId?: string;
  playlistId?: string;
  setVideoId?: string;
  liked?: boolean;
  recommended?: boolean;
  shuffleOrder?: number;
  queueSource?: "manual";
};
export type Shelf = { title: string; items: Item[] };
export type Page = {
  title: string;
  shelves: Shelf[];
  items: Item[];
  personal: boolean;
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
    error?: string;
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
export type Features = { version:number; hiddenShelves:string[]; hideVideos:boolean; musicOnly:boolean; theme:"system"|"light"|"dark"; font:"system"|"sans"|"serif"; reduceMotion:boolean; playerMode:"full"|"compact"; language:string; crossfadeSeconds:number;audioCacheBytes:number;imageCacheBytes:number };
export type ListeningEvent={sessionId:string;trackId:string;title:string;artist:string;album?:string;startedAt:string;durationSeconds:number};
export const defaultFeatures: Features = {version:1,hiddenShelves:[],hideVideos:false,musicOnly:false,theme:"system",font:"system",reduceMotion:false,playerMode:"full",language:"id",crossfadeSeconds:0,audioCacheBytes:512*1024*1024,imageCacheBytes:128*1024*1024};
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
