import type { StreamInfo } from "./types";

type Segment = { id: string; info: StreamInfo; start: number; end: number };

// A single decoder/output timeline. Independent files are appended in sequence;
// changing the displayed queue item never pauses or replaces the audio element.
// Other formats retain the ordinary two-element streaming path.
export class GaplessStream {
  static supported(info: StreamInfo) {
    return typeof MediaSource !== "undefined" &&
      /^audio\/webm\b/i.test(info.mime) && /opus/i.test(info.mime) &&
      MediaSource.isTypeSupported(info.mime);
  }

  readonly mediaSource = new MediaSource();
  readonly url = URL.createObjectURL(this.mediaSource);
  current: Segment;
  following: Segment | null = null;
  private sourceBuffer?: SourceBuffer;
  private lifetime = new AbortController();
  private serial: Promise<unknown>;
  private disposed = false;
  private stage = "open";

  constructor(
    readonly media: HTMLAudioElement,
    id: string,
    info: StreamInfo,
    private onFailure: (reason: string) => void,
  ) {
    this.current = { id, info, start: 0, end: info.duration };
    this.serial = this.open().then(async () => {
      await this.append(this.current, this.lifetime.signal);
    }).catch((e) => {
      if (!this.disposed) this.onFailure(`${this.stage}:${e instanceof Error ? e.name : "Error"}`);
    });
  }

  private async open() {
    await new Promise<void>((resolve, reject) => {
      this.mediaSource.addEventListener("sourceopen", () => resolve(), { once: true });
      this.lifetime.signal.addEventListener("abort", () => reject(new DOMException("Disposed", "AbortError")), { once: true });
    });
    this.sourceBuffer = this.mediaSource.addSourceBuffer(this.current.info.mime);
    this.sourceBuffer.mode = "sequence";
  }

  private async update(action: () => void) {
    const buffer = this.sourceBuffer!;
    if (this.disposed) throw new DOMException("Disposed", "AbortError");
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        buffer.removeEventListener("updateend", done);
        buffer.removeEventListener("error", error);
        this.lifetime.signal.removeEventListener("abort", error);
      };
      const done = () => { cleanup(); resolve(); };
      const error = () => { cleanup(); reject(new Error("Media buffer unavailable")); };
      buffer.addEventListener("updateend", done, { once: true });
      buffer.addEventListener("error", error, { once: true });
      this.lifetime.signal.addEventListener("abort", error, { once: true });
      try { action(); } catch (e) { cleanup(); reject(e); }
    });
  }

  private async append(segment: Segment, signal: AbortSignal, onReady?: () => void) {
    // Bounded memory and requests. Audio remains in memory, never on disk.
    this.stage = "fetch";
    const response = await fetch(segment.info.url, { signal });
    if (!response.ok || !response.body) throw new Error("Stream unavailable");
    const reader = response.body.getReader();
    const buffer = this.sourceBuffer!;
    try {
      if (Number(response.headers.get("Content-Length")) > 40 * 1024 * 1024)
        throw new Error("Stream exceeds buffer budget");
      let size = 0;
      let ready = false;
      for (;;) {
        this.stage = "read";
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 40 * 1024 * 1024) throw new Error("Stream exceeds buffer budget");
        // Chromium's audio quota is much smaller than the video quota. Feed
        // small pieces, cap lookahead and evict played packets while streaming.
        for (let offset = 0; offset < value.length; offset += 64 * 1024) {
          while (buffer.buffered.length && buffer.buffered.end(buffer.buffered.length - 1) - this.media.currentTime > 45) {
            await new Promise<void>((resolve, reject) => {
              const abort = () => { clearTimeout(timer); reject(new DOMException("Disposed", "AbortError")); };
              const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, 100);
              signal.addEventListener("abort", abort, { once: true });
              if (signal.aborted) abort();
            });
          }
          const cutoff = this.media.currentTime - 20;
          if (cutoff > 0 && buffer.buffered.length && buffer.buffered.start(0) < cutoff - 5)
            await this.update(() => buffer.remove(0, cutoff));
          this.stage = "append";
          await this.update(() => buffer.appendBuffer(value.slice(offset, offset + 64 * 1024)));
          if (!ready && buffer.buffered.length && buffer.buffered.end(buffer.buffered.length - 1) > segment.start + 0.5) {
            ready = true;
            onReady?.();
          }
        }
      }
      if (!buffer.buffered.length) throw new Error("Empty media buffer");
      const end = buffer.buffered.end(buffer.buffered.length - 1);
      this.stage = "finish";
      if (this.mediaSource.readyState === "open") this.mediaSource.endOfStream();
      segment.end = end;
    } finally {
      await reader.cancel().catch(() => {});
    }
  }

  canAppend(info: StreamInfo) {
    return !this.disposed && GaplessStream.supported(info) &&
      info.mime === this.current.info.mime &&
      info.channels === this.current.info.channels &&
      info.sampleRate === this.current.info.sampleRate;
  }

  async prepare(id: string, info: StreamInfo, signal: AbortSignal, onReady: () => void) {
    if (!this.canAppend(info)) return false;
    const task = this.serial.then(async () => {
      if (signal.aborted || this.disposed) return false;
      if (this.following) return this.following.id === id;
      const start = this.current.end;
      // Reopen a completed stream and explicitly place the next initialization
      // segment on the same timeline. No JS play()/ended round trip at the join.
      const buffer = this.sourceBuffer!;
      const segment = { id, info, start, end: start + info.duration };
      try {
        buffer.timestampOffset = start;
        // Once appending starts, the stream lifetime owns cancellation. The
        // preload effect is cleaned up at a normal queue handoff as well.
        await this.append(segment, this.lifetime.signal, () => {
          if (this.disposed) return;
          this.following = segment;
          onReady();
        });
        if (this.disposed) return false;
        return true;
      } catch (e) {
        // A partial future segment must never play as a different queue item.
        if (!this.disposed) this.onFailure(`${this.stage}:${e instanceof Error ? e.name : "Error"}`);
        return false;
      }
    });
    this.serial = task;
    return task;
  }

  advance(id: string) {
    if (!this.following || this.following.id !== id) return false;
    this.current = this.following;
    this.following = null;
    return true;
  }

  position() { return Math.max(0, this.media.currentTime - this.current.start); }
  duration() { return Math.max(0, this.current.end - this.current.start); }
  seek(value: number) {
    const target = this.current.start + Math.min(value, this.duration());
    const ranges = this.media.buffered;
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= target && target <= ranges.end(i)) {
        this.media.currentTime = target;
        return true;
      }
    }
    return false;
  }
  destroy() {
    this.disposed = true;
    this.lifetime.abort();
    URL.revokeObjectURL(this.url);
  }
}
