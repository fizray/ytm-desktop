import { useEffect, useRef, useState } from "react";

export function isHlsUrl(url: string): boolean {
  return /\.m3u8(?:$|[?#])/i.test(url.trim());
}

export type MotionVideoElementLike = {
  src: string;
  paused: boolean;
  readyState: number;
  play: () => Promise<void> | void;
  pause: () => void;
  load: () => void;
  canPlayType: (mime: string) => string;
  getAttribute: (name: string) => string | null;
  removeAttribute: (name: string) => void;
  addEventListener: (
    event: string,
    listener: () => void,
    options?: { once?: boolean },
  ) => void;
  removeEventListener: (event: string, listener: () => void) => void;
};

export type HlsInstanceLike = {
  on: (event: string, handler: (event: string, data?: { fatal?: boolean; type?: string }) => void) => void;
  loadSource: (url: string) => void;
  attachMedia: (el: unknown) => void;
  startLoad: () => void;
  recoverMediaError: () => void;
  destroy: () => void;
};

export type HlsStaticLike = {
  isSupported: () => boolean;
  Events: {
    MANIFEST_PARSED: string;
    ERROR: string;
  };
  ErrorTypes: {
    NETWORK_ERROR: string;
    MEDIA_ERROR: string;
  };
  new (config: {
    capLevelToPlayerSize: boolean;
    maxBufferLength: number;
    enableWorker: boolean;
  }): HlsInstanceLike;
};

export type AttachMotionPlaybackOptions = {
  el: MotionVideoElementLike;
  url: string;
  isPlaying: () => boolean;
  isDocumentHidden?: () => boolean;
  onReady: () => void;
  onError: () => void;
  loadHls?: () => Promise<HlsStaticLike>;
};

export function attachMotionPlayback({
  el,
  url,
  isPlaying,
  isDocumentHidden = () =>
    typeof document !== "undefined" ? document.hidden : false,
  onReady,
  onError,
  loadHls = () =>
    import("hls.js").then(({ default: Hls }) => Hls as unknown as HlsStaticLike),
}: AttachMotionPlaybackOptions): () => void {
  let destroyed = false;
  let hls: HlsInstanceLike | null = null;
  let networkRecoveries = 0;
  let mediaRecoveries = 0;

  const markReadyIfPlaying = () => {
    if (!destroyed && el.readyState >= 2 && !el.paused) {
      onReady();
    }
  };

  const tryPlay = () => {
    if (destroyed || !isPlaying() || isDocumentHidden()) return;
    const playResult = el.play();
    if (playResult && typeof playResult.then === "function") {
      void playResult.then(markReadyIfPlaying).catch(() => {});
    } else {
      markReadyIfPlaying();
    }
  };

  const handleLoadedMetadata = () => {
    tryPlay();
  };
  const handleLoadedData = () => {
    tryPlay();
    markReadyIfPlaying();
  };
  const handleCanPlay = () => {
    tryPlay();
    markReadyIfPlaying();
  };
  const handlePlaying = () => {
    if (!destroyed) onReady();
  };
  const handleError = () => {
    if (!destroyed) onError();
  };

  el.addEventListener("loadedmetadata", handleLoadedMetadata);
  el.addEventListener("loadeddata", handleLoadedData);
  el.addEventListener("canplay", handleCanPlay);
  el.addEventListener("playing", handlePlaying);

  if (isHlsUrl(url)) {
    // Use hls.js wherever MediaSource is available; desktop Chromium / WebView2
    // cannot reliably decode Apple Music editorialVideo HLS clips natively.
    void loadHls()
      .then((Hls) => {
        if (destroyed) return;
        if (!Hls.isSupported()) {
          if (el.canPlayType("application/vnd.apple.mpegurl") === "") {
            handleError();
            return;
          }
          el.src = url;
          el.addEventListener("error", handleError, { once: true });
          tryPlay();
          return;
        }
        hls = new Hls({
          capLevelToPlayerSize: true,
          maxBufferLength: 10,
          enableWorker: true,
        });
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (!destroyed) tryPlay();
        });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (destroyed) return;
          if (!data?.fatal) {
            if (
              data?.type === Hls.ErrorTypes.NETWORK_ERROR &&
              networkRecoveries < 2
            ) {
              networkRecoveries += 1;
              hls?.startLoad();
            }
            return;
          }
          if (
            data.type === Hls.ErrorTypes.NETWORK_ERROR &&
            networkRecoveries < 1
          ) {
            networkRecoveries += 1;
            hls?.startLoad();
            return;
          }
          if (
            data.type === Hls.ErrorTypes.MEDIA_ERROR &&
            mediaRecoveries < 1
          ) {
            mediaRecoveries += 1;
            hls?.recoverMediaError();
            return;
          }
          handleError();
        });
        hls.loadSource(url);
        hls.attachMedia(el);
      })
      .catch(() => {
        handleError();
      });
  } else {
    el.src = url;
    el.addEventListener("error", handleError, { once: true });
    tryPlay();
  }

  return () => {
    destroyed = true;
    hls?.destroy();
    el.removeEventListener("loadedmetadata", handleLoadedMetadata);
    el.removeEventListener("loadeddata", handleLoadedData);
    el.removeEventListener("canplay", handleCanPlay);
    el.removeEventListener("playing", handlePlaying);
    el.removeEventListener("error", handleError);
    if (el.getAttribute("src")) {
      el.removeAttribute("src");
      el.load();
    }
  };
}

export type MotionArtworkProps = {
  url: string;
  fallbackUrl?: string;
  className?: string;
  playing?: boolean;
  controls?: boolean;
  onReadyChange?: (ready: boolean) => void;
};

/**
 * Plays motion artwork (Apple Music HLS .m3u8 via hls.js, or direct .mp4 clips
 * such as Spotify Canvas / Tidal) over a static <Cover>. Fades in via
 * data-ready="true" once frames actually start playing, tries fallbackUrl once
 * on fatal error, and degrades cleanly to the underlying static cover if both
 * fail.
 */
export function MotionArtwork({
  url,
  fallbackUrl,
  className,
  playing = true,
  controls = false,
  onReadyChange,
}: MotionArtworkProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const onReadyChangeRef = useRef(onReadyChange);
  onReadyChangeRef.current = onReadyChange;

  const [activeUrl, setActiveUrl] = useState(url);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveUrl(url);
    setReady(false);
    setFailed(false);
  }, [url, fallbackUrl]);

  useEffect(() => {
    onReadyChangeRef.current?.(ready && !failed);
  }, [ready, failed]);

  useEffect(() => {
    return () => {
      onReadyChangeRef.current?.(false);
    };
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeUrl || failed) return;

    return attachMotionPlayback({
      el,
      url: activeUrl,
      isPlaying: () => playingRef.current,
      onReady: () => setReady(true),
      onError: () => {
        if (fallbackUrl && activeUrl !== fallbackUrl) {
          setReady(false);
          setActiveUrl(fallbackUrl);
        } else {
          setReady(false);
          setFailed(true);
        }
      },
    });
  }, [activeUrl, fallbackUrl, failed]);

  useEffect(() => {
    if (failed) return;
    const syncPlayback = () => {
      const el = videoRef.current;
      if (!el) return;
      if (playing && !document.hidden) {
        const playResult = el.play();
        if (playResult && typeof playResult.then === "function") {
          void playResult
            .then(() => {
              if (el.readyState >= 2 && !el.paused) {
                setReady(true);
              }
            })
            .catch(() => {});
        } else if (el.readyState >= 2 && !el.paused) {
          setReady(true);
        }
      } else {
        el.pause();
      }
    };
    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    return () => document.removeEventListener("visibilitychange", syncPlayback);
  }, [playing, activeUrl, failed]);

  if (failed) return null;

  return (
    <video
      ref={videoRef}
      className={className}
      data-ready={ready ? "true" : undefined}
      controls={controls}
      muted
      loop
      playsInline
      autoPlay={playing}
      disablePictureInPicture
      aria-hidden="true"
      onPlaying={() => setReady(true)}
    />
  );
}
