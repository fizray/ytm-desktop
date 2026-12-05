import { describe, expect, it } from "vitest";
import { isHlsUrl } from "./MotionArtwork";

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
