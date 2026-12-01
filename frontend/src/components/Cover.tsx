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

export function isAllowedImageHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return ALLOWED_IMAGE_HOSTS.some((host) => lower === host || lower.endsWith(`.${host}`));
}

export function resolveImageSrc(raw?: string, signature = false): string {
  if (!raw) return "";
  if (raw.startsWith("data:") || raw.startsWith("/api/") || raw.startsWith("blob:")) {
    return raw;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return "";
    if (signature) {
      return `/api/artwork/signature/image?url=${encodeURIComponent(parsed.toString())}`;
    }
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
  const raw = srcOverride || item?.thumbnail || "";
  const resolved = resolveImageSrc(raw);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  if (resolved && !failed) {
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
        onError={() => setFailed(true)}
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
