import { useSyncExternalStore } from "react";

export type PlaybackClockSnapshot = {
  position: number;
  duration: number;
};

type Listener = () => void;

export class PlaybackClockStore {
  private snapshot: PlaybackClockSnapshot = { position: 0, duration: 0 };
  private listeners = new Set<Listener>();

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): PlaybackClockSnapshot => this.snapshot;

  getPosition = (): number => this.snapshot.position;

  getDuration = (): number => this.snapshot.duration;

  setPosition(next: number): void {
    const clamped = Number.isFinite(next) && next > 0 ? next : 0;
    if (Math.abs(clamped - this.snapshot.position) < 0.01) return;
    this.snapshot = { ...this.snapshot, position: clamped };
    this.emit();
  }

  setDuration(next: number): void {
    const clamped = Number.isFinite(next) && next > 0 ? next : 0;
    if (Math.abs(clamped - this.snapshot.duration) < 0.01) return;
    this.snapshot = { ...this.snapshot, duration: clamped };
    this.emit();
  }

  reset(position = 0, duration = this.snapshot.duration): void {
    const nextPos = Number.isFinite(position) && position > 0 ? position : 0;
    const nextDur = Number.isFinite(duration) && duration > 0 ? duration : 0;
    if (nextPos === this.snapshot.position && nextDur === this.snapshot.duration) return;
    this.snapshot = { position: nextPos, duration: nextDur };
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const playbackClock = new PlaybackClockStore();

export function usePlaybackClock(store: PlaybackClockStore = playbackClock): PlaybackClockSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export function usePlaybackPosition(store: PlaybackClockStore = playbackClock): number {
  return useSyncExternalStore(store.subscribe, store.getPosition, store.getPosition);
}

export function usePlaybackDuration(store: PlaybackClockStore = playbackClock): number {
  return useSyncExternalStore(store.subscribe, store.getDuration, store.getDuration);
}
