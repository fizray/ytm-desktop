import { describe, expect, it, vi } from "vitest";
import {
  attachMotionPlayback,
  isHlsUrl,
  type HlsInstanceLike,
  type HlsStaticLike,
  type MotionVideoElementLike,
} from "./MotionArtwork";

function createFakeVideo(): MotionVideoElementLike & {
  emit: (event: string) => void;
  playCalls: number;
} {
  const listeners = new Map<string, Set<() => void>>();
  const video = {
    src: "",
    paused: true,
    readyState: 0,
    playCalls: 0,
    play() {
      this.playCalls += 1;
      this.paused = false;
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
    },
    load() {},
    canPlayType: () => "",
    getAttribute(name: string) {
      return name === "src" && this.src ? this.src : null;
    },
    removeAttribute(name: string) {
      if (name === "src") this.src = "";
    },
    addEventListener(event: string, listener: () => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(listener);
    },
    removeEventListener(event: string, listener: () => void) {
      listeners.get(event)?.delete(listener);
    },
    emit(event: string) {
      for (const fn of [...(listeners.get(event) ?? [])]) {
        fn();
      }
    },
  };
  return video;
}

function createFakeHlsClass() {
  const handlers = new Map<
    string,
    Array<(event: string, data?: { fatal?: boolean; type?: string }) => void>
  >();
  let instance: (HlsInstanceLike & {
    loadedUrl: string;
    startLoadCalls: number;
    recoverMediaCalls: number;
    destroyed: boolean;
  }) | null = null;

  class FakeHls implements HlsInstanceLike {
    static isSupported = () => true;
    static Events = {
      MANIFEST_PARSED: "hlsManifestParsed",
      ERROR: "hlsError",
    };
    static ErrorTypes = {
      NETWORK_ERROR: "networkError",
      MEDIA_ERROR: "mediaError",
    };
    loadedUrl = "";
    startLoadCalls = 0;
    recoverMediaCalls = 0;
    destroyed = false;

    constructor() {
      instance = this;
    }

    on(
      event: string,
      handler: (event: string, data?: { fatal?: boolean; type?: string }) => void,
    ) {
      if (!handlers.has(event)) handlers.set(event, []);
      handlers.get(event)!.push(handler);
    }
    loadSource(url: string) {
      this.loadedUrl = url;
    }
    attachMedia() {}
    startLoad() {
      this.startLoadCalls += 1;
    }
    recoverMediaError() {
      this.recoverMediaCalls += 1;
    }
    destroy() {
      this.destroyed = true;
    }
  }

  return {
    HlsClass: FakeHls as unknown as HlsStaticLike,
    getInstance: () => instance,
    emit(event: string, data?: { fatal?: boolean; type?: string }) {
      for (const fn of handlers.get(event) ?? []) {
        fn(event, data);
      }
    },
  };
}

describe("isHlsUrl", () => {
  it("detects Apple Music HLS .m3u8 URLs with or without query params", () => {
    expect(
      isHlsUrl("https://mvod.itunes.apple.com/itunes-assets/HLSVideo/master.m3u8"),
    ).toBe(true);
    expect(
      isHlsUrl("https://mvod.itunes.apple.com/video/clip.M3U8?token=abc#frag"),
    ).toBe(true);
  });

  it("treats direct MP4 / Spotify Canvas URLs as non-HLS", () => {
    expect(
      isHlsUrl("https://canvaz.scdn.co/upload/artist/video/clip.mp4"),
    ).toBe(false);
    expect(isHlsUrl("https://example.com/motion.webm?m3u8=1")).toBe(false);
  });
});

describe("attachMotionPlayback", () => {
  it("triggers play on HLS MANIFEST_PARSED and marks ready once frames are available", async () => {
    const video = createFakeVideo();
    const fakeHls = createFakeHlsClass();
    const onReady = vi.fn();
    const onError = vi.fn();

    const cleanup = attachMotionPlayback({
      el: video,
      url: "https://mvod.itunes.apple.com/video/clip.m3u8",
      isPlaying: () => true,
      isDocumentHidden: () => false,
      onReady,
      onError,
      loadHls: () => Promise.resolve(fakeHls.HlsClass),
    });

    await Promise.resolve();
    expect(fakeHls.getInstance()?.loadedUrl).toBe(
      "https://mvod.itunes.apple.com/video/clip.m3u8",
    );
    expect(video.playCalls).toBe(0);

    video.readyState = 3;
    fakeHls.emit("hlsManifestParsed");
    await Promise.resolve();

    expect(video.playCalls).toBe(1);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();

    cleanup();
    expect(fakeHls.getInstance()?.destroyed).toBe(true);
  });

  it("recovers from non-fatal HLS network errors via startLoad and triggers play on canplay", async () => {
    const video = createFakeVideo();
    const fakeHls = createFakeHlsClass();
    const onReady = vi.fn();
    const onError = vi.fn();

    const cleanup = attachMotionPlayback({
      el: video,
      url: "https://mvod.itunes.apple.com/video/clip.m3u8",
      isPlaying: () => true,
      isDocumentHidden: () => false,
      onReady,
      onError,
      loadHls: () => Promise.resolve(fakeHls.HlsClass),
    });

    await Promise.resolve();
    fakeHls.emit("hlsError", { fatal: false, type: "networkError" });
    expect(fakeHls.getInstance()?.startLoadCalls).toBe(1);
    expect(onError).not.toHaveBeenCalled();

    video.readyState = 4;
    video.emit("canplay");
    await Promise.resolve();

    expect(video.playCalls).toBe(1);
    expect(onReady).toHaveBeenCalled();
    cleanup();
  });

  it("triggers play and marks ready for direct MP4 clips on canplay without waiting for playing event", async () => {
    const video = createFakeVideo();
    const onReady = vi.fn();
    const onError = vi.fn();

    const cleanup = attachMotionPlayback({
      el: video,
      url: "https://canvaz.scdn.co/upload/artist/video/clip.mp4",
      isPlaying: () => true,
      isDocumentHidden: () => false,
      onReady,
      onError,
    });

    expect(video.src).toBe("https://canvaz.scdn.co/upload/artist/video/clip.mp4");
    expect(video.playCalls).toBe(1);

    video.readyState = 3;
    video.emit("canplay");
    await Promise.resolve();

    expect(onReady).toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    cleanup();
  });
});
