import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import {
  MOCK_TRACKS,
  MOCK_SHELVES,
  MOCK_PINS,
  MOCK_TELEMETRY,
  SVG_ARTWORK_1,
  SVG_ARTWORK_2,
  SVG_ARTWORK_3,
  SVG_ARTWORK_4,
} from "./mockData";

function relativeLuminance(hex: string): number {
  const rgb = hex.replace("#", "").match(/.{2}/g)!.map((x) => parseInt(x, 16) / 255);
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe("Anti-Slop Mock Data Integrity & Rules Verification", () => {
  it("contains no forbidden em dashes in lyrics or metadata (R-02)", () => {
    for (const track of MOCK_TRACKS) {
      expect(track.title).not.toContain("—");
      expect(track.artist).not.toContain("—");
      expect(track.album).not.toContain("—");
      expect(track.artistInfo.bio).not.toContain("—");

      for (const line of track.lyrics) {
        expect(line.text).not.toContain("—");
        if (line.translation) expect(line.translation).not.toContain("—");
        if (line.romaji) expect(line.romaji).not.toContain("—");
      }
    }

    for (const shelf of MOCK_SHELVES) {
      expect(shelf.title).not.toContain("—");
      expect(shelf.subtitle).not.toContain("—");
    }
  });

  it("contains no empty AI buzzwords (R-16)", () => {
    const buzzwords = [
      "game-changer",
      "cutting-edge",
      "revolutionary",
      "elevate",
      "empower",
      "delve",
      "seamless",
      "robust",
      "unlock",
    ];

    for (const track of MOCK_TRACKS) {
      const bioLower = track.artistInfo.bio.toLowerCase();
      for (const bw of buzzwords) {
        expect(bioLower).not.toContain(bw);
      }
    }
  });

  it("validates that all tracks have explicit durations, audio specs, and valid codecs", () => {
    for (const track of MOCK_TRACKS) {
      expect(track.duration).toBeGreaterThan(0);
      expect(track.sampleRate).toBeTruthy();
      expect(track.bitDepth).toBeTruthy();
      expect(track.codec).toBeTruthy();
      expect(track.lyrics.length).toBeGreaterThan(0);
    }
  });

  it("validates that album artwork uses self-contained bespoke SVGs with no forbidden purple stops (R-01)", () => {
    const allSvgs = [SVG_ARTWORK_1, SVG_ARTWORK_2, SVG_ARTWORK_3, SVG_ARTWORK_4];
    for (const svgUri of allSvgs) {
      expect(svgUri.startsWith("data:image/svg+xml;utf8,")).toBe(true);
      const decoded = decodeURIComponent(svgUri);
      expect(decoded).toContain("<svg");
      expect(decoded).toContain("</svg>");
      expect(decoded.toLowerCase()).not.toContain("#8338ec");
    }
  });

  it("validates WCAG AA contrast compliance (>= 4.5:1) for text color tokens (R-25)", () => {
    const studioDarkBg = "#0b0c0e";
    const studioDarkSurface = "#121317";
    const studioDarkText = "#f8fafc";
    const studioDarkMuted = "#94a3b8";
    const studioDarkSubtle = "#8b949e";

    expect(contrastRatio(studioDarkBg, studioDarkText)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(studioDarkBg, studioDarkMuted)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(studioDarkSurface, studioDarkSubtle)).toBeGreaterThanOrEqual(4.5);

    const lightSurface = "#ffffff";
    const lightText = "#0f172a";
    const lightMuted = "#475569";
    const lightSubtle = "#57606a";

    expect(contrastRatio(lightSurface, lightText)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(lightSurface, lightMuted)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(lightSurface, lightSubtle)).toBeGreaterThanOrEqual(4.5);
  });

  it("validates audio telemetry structure and WASAPI indicators", () => {
    expect(MOCK_TELEMETRY.wasapiMode).toContain("WASAPI");
    expect(MOCK_TELEMETRY.bufferLatencyMs).toBeLessThan(10);
    expect(MOCK_TELEMETRY.bufferUnderruns).toBe(0);
  });

  it("validates shelves have distinct tracks and valid IDs", () => {
    expect(MOCK_SHELVES.length).toBeGreaterThanOrEqual(3);
    for (const shelf of MOCK_SHELVES) {
      expect(shelf.tracks.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("validates that ANTISLOP-MOCKUPS.md contains no em-dashes or AI marketing buzzwords", () => {
    const docPath = path.resolve(__dirname, "../../../docs/ANTISLOP-MOCKUPS.md");
    expect(fs.existsSync(docPath)).toBe(true);
    const content = fs.readFileSync(docPath, "utf-8");

    // Check no em-dash or en-dash in prose
    expect(content).not.toMatch(/[\u2013\u2014]/);

    // Check no empty AI marketing praise in document prose
    const forbiddenBuzzwords = ["world-class", "game-changer", "revolutionary", "elevate", "delve", "seamless"];
    const lines = content.split("\n");
    for (const line of lines) {
      if (line.includes("AI buzzwords")) continue; // Skip explicit rule definition row
      for (const bw of forbiddenBuzzwords) {
        expect(line.toLowerCase()).not.toContain(bw);
      }
    }
  });

  it("validates responsive CSS rules for mobile and compact desktop in mock.css (R-03)", () => {
    const cssPath = path.resolve(__dirname, "./mock.css");
    expect(fs.existsSync(cssPath)).toBe(true);
    const css = fs.readFileSync(cssPath, "utf-8");
    expect(css).toContain("@media (max-width: 960px)");
    expect(css).toContain("@media (max-width: 768px)");
  });

  it("validates that all 7 screenshot artifacts exist in artifacts/mockups with valid file sizes", () => {
    const artifactsDir = path.resolve(__dirname, "../../../artifacts/mockups");
    const requiredArtifacts = [
      "mockup-1-studio-pro.png",
      "mockup-1-empty-state.png",
      "mockup-1-loading-state.png",
      "mockup-1-error-state.png",
      "mockup-2-editorial-zen.png",
      "mockup-2-zen-focus-mode.png",
      "anti-slop-audit-matrix.png",
    ];

    for (const file of requiredArtifacts) {
      const filePath = path.join(artifactsDir, file);
      expect(fs.existsSync(filePath), `Missing screenshot: ${file}`).toBe(true);
      const stat = fs.statSync(filePath);
      expect(stat.size).toBeGreaterThan(10000);
    }
  });
});
