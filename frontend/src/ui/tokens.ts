export type ThemePalette = {
  bg: string;
  surface: string;
  raised: string;
  hover: string;
  border: string;
  text: string;
  muted: string;
  subtle: string;
  accent: string;
  accentText: string;
  focusRing: string;
  danger: string;
  warning: string;
  success: string;
};

export const THEME_PALETTES: Record<"dark" | "oled" | "light", ThemePalette> = {
  dark: {
    bg: "#121316",
    surface: "#181a1f",
    raised: "#1f2128",
    hover: "#282b34",
    border: "#2e323d",
    text: "#f4f5f7",
    muted: "#9ca3b0",
    subtle: "#8e96a4",
    accent: "#e07a5f",
    accentText: "#121316",
    focusRing: "#f08a6f",
    danger: "#f87171",
    warning: "#fbbf24",
    success: "#4ade80",
  },
  oled: {
    bg: "#000000",
    surface: "#090a0c",
    raised: "#111216",
    hover: "#1a1c22",
    border: "#252730",
    text: "#ffffff",
    muted: "#a1a1aa",
    subtle: "#8e929c",
    accent: "#e88267",
    accentText: "#000000",
    focusRing: "#f5977e",
    danger: "#f87171",
    warning: "#fbbf24",
    success: "#4ade80",
  },
  light: {
    bg: "#faf9f7",
    surface: "#ffffff",
    raised: "#f3f1ed",
    hover: "#e8e5df",
    border: "#d6d3cd",
    text: "#1c1917",
    muted: "#57534e",
    subtle: "#5c5752",
    accent: "#b8442a",
    accentText: "#ffffff",
    focusRing: "#b8442a",
    danger: "#b91c1c",
    warning: "#92400e",
    success: "#15803d",
  },
};

export function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const parts = clean.match(/.{2}/g);
  if (!parts || parts.length !== 3) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  const [r, g, b] = parts.map((part) => {
    const channel = parseInt(part, 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
