import { api } from "./api";
import type { NativeAudioStatus } from "./types";

export const startNativeAudio = (id: string, quality: string, position = 0, signal?: AbortSignal) =>
  api<NativeAudioStatus>("native-audio/start", { id, quality, position }, undefined, signal);

export const nativeAudioStatus = () =>
  api<NativeAudioStatus>("native-audio/status");

export const nativeAudioControl = (action: "pause" | "resume" | "stop") =>
  api<NativeAudioStatus>(`native-audio/${action}`, {});

export const seekNativeAudio = (position: number) =>
  api<NativeAudioStatus>("native-audio/seek", { position });

export const setNativeAudioVolume = (volume: number) =>
  api<NativeAudioStatus>("native-audio/volume", { volume });
