import { useEffect, useRef, useState } from "react";

export function isHlsUrl(url: string): boolean {
  return /\.m3u8(?:$|[?#])/i.test(url.trim());
}

const canPlayNativeHls = (el: HTMLVideoElement): boolean =>
  el.canPlayType("application/vnd.apple.mpegurl") !== "";

export type MotionArtworkProps = {
  url: string;
  fallbackUrl?: string;
  className?: string;
  playing?: boolean;
  controls?: boolean;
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
}: MotionArtworkProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [activeUrl, setActiveUrl] = useState(url);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveUrl(url);
    setReady(false);
    setFailed(false);
  }, [url, fallbackUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeUrl || failed) return;

    let destroyed = false;
    let hls: import("hls.js").default | null = null;

    const retryOrFail = () => {
      if (destroyed) return;
      if (fallbackUrl && activeUrl !== fallbackUrl) {
        setReady(false);
        setActiveUrl(fallbackUrl);
      } else {
        setReady(false);
        setFailed(true);
      }
    };

    if (isHlsUrl(activeUrl)) {
      // Use hls.js wherever MediaSource is available; desktop Chromium / WebView2
      // cannot reliably decode Apple Music editorialVideo HLS clips natively.
      void import("hls.js")
        .then(({ default: Hls }) => {
          if (destroyed) return;
          if (!Hls.isSupported()) {
            if (!canPlayNativeHls(el)) {
              retryOrFail();
              return;
            }
            el.src = activeUrl;
            el.addEventListener("error", retryOrFail, { once: true });
            return;
          }
          hls = new Hls({
            capLevelToPlayerSize: true,
            maxBufferLength: 10,
            enableWorker: true,
          });
          hls.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal) retryOrFail();
          });
          hls.loadSource(activeUrl);
          hls.attachMedia(el);
        })
        .catch(() => {
          retryOrFail();
        });
    } else {
      el.src = activeUrl;
      el.addEventListener("error", retryOrFail, { once: true });
    }

    return () => {
      destroyed = true;
      hls?.destroy();
      el.removeEventListener("error", retryOrFail);
      if (el.getAttribute("src")) {
        el.removeAttribute("src");
        el.load();
      }
    };
  }, [activeUrl, fallbackUrl, failed]);

  useEffect(() => {
    if (failed) return;
    const syncPlayback = () => {
      const el = videoRef.current;
      if (!el) return;
      if (playing && !document.hidden) {
        void el.play().catch(() => {});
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
