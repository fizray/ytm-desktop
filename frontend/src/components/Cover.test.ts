import { describe, expect, it } from "vitest";
import { resolveImageSrc, upgradeArtworkUrl } from "./Cover";

describe("Cover high-res artwork upgrading", () => {
  it("upgrades lh3.googleusercontent.com low-res square thumbnails to 1200px for full player", () => {
    const raw = "https://lh3.googleusercontent.com/stars-of-lyra=w120-h120-l90-rj";
    expect(upgradeArtworkUrl(raw, 560)).toBe(
      "https://lh3.googleusercontent.com/stars-of-lyra=w1200-h1200-l90-rj",
    );
  });

  it("snaps smaller covers to standard cached square sizes to prevent 429s", () => {
    const raw = "https://lh3.googleusercontent.com/cover=w60-h60-l90-rj";
    // In Node/vitest (window undefined -> dpr=2): 40*2=80 -> snaps to 120; 208*2=416 -> snaps to 544.
    expect(upgradeArtworkUrl(raw, 40)).toBe(
      "https://lh3.googleusercontent.com/cover=w120-h120-l90-rj",
    );
    expect(upgradeArtworkUrl(raw, 208)).toBe(
      "https://lh3.googleusercontent.com/cover=w544-h544-l90-rj",
    );
  });

  it("preserves non-square aspect ratio on wide googleusercontent banners", () => {
    const raw = "https://lh3.googleusercontent.com/hero=w400-h200-l90-rj";
    expect(upgradeArtworkUrl(raw, 560)).toBe(
      "https://lh3.googleusercontent.com/hero=w1200-h600-l90-rj",
    );
  });

  it("upgrades mzstatic and small ytimg thumbnails and routes allowed hosts through /api/image", () => {
    expect(
      upgradeArtworkUrl("https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg", 560),
    ).toBe("https://is1-ssl.mzstatic.com/image/thumb/a/1200x1200bb.jpg");

    expect(
      upgradeArtworkUrl("https://i.ytimg.com/vi/abc12345678/mqdefault.jpg", 560),
    ).toBe("https://i.ytimg.com/vi/abc12345678/hqdefault.jpg");

    const proxied = resolveImageSrc(
      "https://lh3.googleusercontent.com/cover=w60-h60-l90-rj",
      560,
    );
    expect(proxied).toBe(
      `/api/image?url=${encodeURIComponent("https://lh3.googleusercontent.com/cover=w1200-h1200-l90-rj")}`,
    );
  });
});
