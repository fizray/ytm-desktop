import { useEffect, useState } from "react";
import { Music2 } from "lucide-react";
import type { Item } from "../types";

const ALLOWED_IMAGE_HOSTS = [
  "ytimg.com",
  "googleusercontent.com",
  "ggpht.com",
  "mzstatic.com",
  "resources.tidal.com",
  "scdn.co",
  "spotifycdn.com",
];

// Standard square sizes YouTube Music's own pages request (matches BitChord's
// SQUARE_SIZES). Snapping to these keeps requests on cached CDN variants so
// googleusercontent never 429s on uncached sizes.
const SQUARE_SIZES = [60, 120, 226, 544, 1200];

const GOOGLE_RESIZABLE_HOST = /(?:^|\.)(?:googleusercontent\.com|ggpht\.com)$/i;
const MZSTATIC_HOST = /(?:^|\.)mzstatic\.com$/i;
const YTIMG_HOST = /(?:^|\.)ytimg\.com$/i;
const GOOGLE_SIZE_SUFFIX = /=[^/=]*$/;
const GOOGLE_WH_PARAM = /(?:^|[=-])w(\d+)-h(\d+)(?:-|$)/;
const MZSTATIC_SIZE_PATH = /\/(\d+)x(\d+)([a-zA-Z0-9_-]{0,8})\.(jpg|jpeg|png|webp)$/;
const YTIMG_SMALL_PATH = /\/(?:default|mqdefault)\.(jpg|webp)$/;

export function isAllowedImageHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return ALLOWED_IMAGE_HOSTS.some((host) => lower === host || lower.endsWith(`.${host}`));
}

export function snapArtworkPixels(cssPx: number): number {
  const dpr = Math.min(
    typeof window === "undefined" ? 2 : window.devicePixelRatio || 1,
    3,
  );
  const needed = Math.max(1, cssPx) * dpr;
  return (
    SQUARE_SIZES.find((s) => s >= needed) ??
    SQUARE_SIZES[SQUARE_SIZES.length - 1]
  );
}

/**
 * Upgrades resizable YouTube Music / Apple Music artwork URLs to a crisp
 * standard CDN size matching `cssPx * devicePixelRatio` (up to 1200px).
 */
export function upgradeArtworkUrl(raw: string, cssPx?: number): string {
  if (!raw || !cssPx || cssPx <= 0) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return raw;
    const host = parsed.hostname.toLowerCase();
    const px = snapArtworkPixels(cssPx);

    if (GOOGLE_RESIZABLE_HOST.test(host)) {
      const suffixMatch = parsed.pathname.match(GOOGLE_SIZE_SUFFIX);
      if (suffixMatch) {
        const wh = suffixMatch[0].match(GOOGLE_WH_PARAM);
        if (wh) {
          const w = Number(wh[1]);
          const h = Number(wh[2]);
          if (w > 0 && h > 0 && Math.abs(w - h) > 2) {
            if (w >= px && h >= px) return parsed.toString();
            const newW = px;
            const newH = Math.max(1, Math.round((px * h) / w));
            parsed.pathname = parsed.pathname.replace(
              GOOGLE_SIZE_SUFFIX,
              `=w${newW}-h${newH}-l90-rj`,
            );
            return parsed.toString();
          }
        }
        parsed.pathname = parsed.pathname.replace(
          GOOGLE_SIZE_SUFFIX,
          `=w${px}-h${px}-l90-rj`,
        );
        return parsed.toString();
      }
      if (parsed.pathname && !parsed.pathname.endsWith("/")) {
        parsed.pathname = `${parsed.pathname}=w${px}-h${px}-l90-rj`;
        return parsed.toString();
      }
      return parsed.toString();
    }

    if (MZSTATIC_HOST.test(host)) {
      const m = parsed.pathname.match(MZSTATIC_SIZE_PATH);
      if (m) {
        const w = Number(m[1]);
        const h = Number(m[2]);
        if (w > 0 && h > 0 && w === h && w < px) {
          parsed.pathname = parsed.pathname.replace(
            MZSTATIC_SIZE_PATH,
            `/${px}x${px}${m[3]}.${m[4]}`,
          );
          return parsed.toString();
        }
      }
      return parsed.toString();
    }

    if (YTIMG_HOST.test(host) && px >= 226 && YTIMG_SMALL_PATH.test(parsed.pathname)) {
      parsed.pathname = parsed.pathname.replace(YTIMG_SMALL_PATH, "/hqdefault.$1");
      return parsed.toString();
    }

    return parsed.toString();
  } catch {
    return raw;
  }
}

export function resolveImageSrc(raw?: string, size?: number): string {
  if (!raw) return "";
  if (raw.startsWith("data:") || raw.startsWith("/api/") || raw.startsWith("blob:")) {
    return raw;
  }
  try {
    const target = size ? upgradeArtworkUrl(raw, size) : raw;
    const parsed = new URL(target);
    if (parsed.protocol !== "https:") return "";
    if (isAllowedImageHost(parsed.hostname)) {
      return `/api/image?url=${encodeURIComponent(parsed.toString())}`;
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

export function Cover({
  item,
  srcOverride,
  size = 48,
  priority = false,
  className = "",
}: {
  item?: Item;
  srcOverride?: string;
  size?: number;
  priority?: boolean;
  className?: string;
}) {
  const candidates: string[] = [];
  const pushUnique = (u: string) => {
    if (u && !candidates.includes(u)) candidates.push(u);
  };
  if (srcOverride) {
    pushUnique(resolveImageSrc(srcOverride, size));
    pushUnique(resolveImageSrc(srcOverride));
  }
  if (item?.thumbnail) {
    pushUnique(resolveImageSrc(item.thumbnail, size));
    pushUnique(resolveImageSrc(item.thumbnail));
  }

  const candidateKey = candidates.join("\0");
  const [candidateIndex, setCandidateIndex] = useState(0);

  useEffect(() => {
    setCandidateIndex(0);
  }, [candidateKey]);

  const resolved = candidates[candidateIndex] || "";

  if (resolved) {
    return (
      <img
        className={`cover ${item?.kind === "artist" ? "artist-cover" : ""} ${className}`.trim()}
        width={size}
        height={size}
        style={{ aspectRatio: "1 / 1" }}
        src={resolved}
        alt=""
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={priority ? "high" : undefined}
        referrerPolicy="same-origin"
        onError={() => setCandidateIndex((idx) => idx + 1)}
      />
    );
  }

  return (
    <div
      className={`cover cover-placeholder ${item?.kind === "artist" ? "artist-cover" : ""} ${className}`.trim()}
      style={{ width: size, height: size, aspectRatio: "1 / 1" }}
      aria-hidden="true"
    >
      <Music2 size={Math.min(Math.round(size * 0.42), 30)} />
    </div>
  );
}
