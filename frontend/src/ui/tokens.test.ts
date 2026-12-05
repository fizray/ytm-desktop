import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { THEME_PALETTES, contrastRatio } from "./tokens";

describe("Editorial Swiss Zen WCAG AA Contrast & Anti-Slop Guarantees", () => {
  for (const [name, palette] of Object.entries(THEME_PALETTES)) {
    it(`meets WCAG AA >= 4.5:1 text contrast on ${name} theme`, () => {
      for (const surface of [palette.bg, palette.surface, palette.raised]) {
        expect(contrastRatio(palette.text, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(palette.muted, surface)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrastRatio(palette.subtle, palette.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.accentText, palette.accent)).toBeGreaterThanOrEqual(4.5);
    });

    it(`meets WCAG AA >= 3.0:1 interactive contrast for accent & focus ring on ${name} theme`, () => {
      for (const surface of [palette.bg, palette.surface, palette.raised]) {
        expect(contrastRatio(palette.accent, surface)).toBeGreaterThanOrEqual(3.0);
        expect(contrastRatio(palette.focusRing, surface)).toBeGreaterThanOrEqual(3.0);
        expect(contrastRatio(palette.danger, surface)).toBeGreaterThanOrEqual(3.0);
      }
    });
  }

  it("enforces Glass Dose Cap: backdrop-filter blur appears ONLY on the bottom player bar, floating full-player panel, and hover-revealed full-player sidebar", () => {
    const styleCss = fs.readFileSync(path.resolve(__dirname, "../style.css"), "utf-8");
    const uiCss = fs.readFileSync(path.resolve(__dirname, "./ui.css"), "utf-8");

    expect(uiCss).not.toContain("backdrop-filter");
    const blurMatches = styleCss.match(/backdrop-filter\s*:\s*blur\(/g) || [];
    // Standard + -webkit- prefix on bottom player bar, floating full-player glass card, and hover-revealed full-player sidebar
    expect(blurMatches.length).toBeLessThanOrEqual(6);
    expect(styleCss).toContain("backdrop-filter: blur(16px)");
    expect(styleCss).toContain("backdrop-filter: blur(22px) saturate(140%)");
    expect(styleCss).not.toContain(".queue-panel");
    expect(styleCss).not.toContain(".editorial-dock");
    expect(styleCss).not.toContain(".zen-overlay");
    expect(styleCss).not.toContain(".zen-trigger-pill");
  });

  it("has zero @mantine imports remaining across frontend/src", () => {
    const srcRoot = path.resolve(__dirname, "..");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|css)$/.test(entry.name)) files.push(full);
      }
    };
    walk(srcRoot);
    for (const file of files) {
      if (file.endsWith("tokens.test.ts")) continue;
      const content = fs.readFileSync(file, "utf-8");
      expect(content, `Unexpected Mantine reference in ${file}`).not.toContain("@mantine/");
    }
  });
});
