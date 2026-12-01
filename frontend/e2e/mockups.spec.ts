import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const artifactsDir = path.resolve(__dirname, "../../artifacts/mockups");

test.use({ baseURL: "http://127.0.0.1:5173" });

test.describe("Anti-Slop Modern UI/UX Mockups Test Suite", () => {
  test.beforeAll(async () => {
    if (!fs.existsSync(artifactsDir)) {
      fs.mkdirSync(artifactsDir, { recursive: true });
    }
  });

  test("Mockup 1 (Studio Pro Hi-Fi) renders correctly and responds to state changes", async ({ page }) => {
    await page.goto("/?mock");

    await expect(page.getByText("ANTISLOP DESIGN LAB 2026")).toBeVisible();
    await expect(page.getByText("Mockup 1: Studio Pro Hi-Fi")).toBeVisible();

    await expect(page.getByText("YTMusic Desktop Studio")).toBeVisible();
    await expect(page.getByRole("button", { name: "Toggle WASAPI audio engine mode" })).toBeVisible();
    await expect(page.getByText("SPECTRUM ANALYZER", { exact: false })).toBeVisible();

    await page.screenshot({ path: path.join(artifactsDir, "mockup-1-studio-pro.png") });

    // Keyboard shortcut test (Space pauses, M mutes)
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Start playback" })).toBeVisible();
    await page.keyboard.press("Space");
    await expect(page.getByRole("button", { name: "Pause playback" })).toBeVisible();

    await page.keyboard.press("KeyM");
    await expect(page.getByRole("button", { name: "Unmute audio" })).toBeVisible();
    await page.keyboard.press("KeyM");
    await expect(page.getByRole("button", { name: "Mute audio" })).toBeVisible();

    // Empty state & recovery
    await page.getByText("Empty").click();
    await expect(page.getByText("No Tracks in Current Session")).toBeVisible();
    await page.screenshot({ path: path.join(artifactsDir, "mockup-1-empty-state.png") });
    await page.getByRole("button", { name: "Load Studio Demo Tracks" }).click();
    await expect(page.getByText("YTMusic Desktop Studio")).toBeVisible();

    // Loading state
    await page.getByText("Loading").click();
    await expect(page.getByText("Initializing Audio Stream Buffer")).toBeVisible();
    await page.screenshot({ path: path.join(artifactsDir, "mockup-1-loading-state.png") });

    // Error state & retry button
    await page.getByText("Error").click();
    await expect(page.getByText("Audio Pipeline Communication Fault")).toBeVisible();
    await page.screenshot({ path: path.join(artifactsDir, "mockup-1-error-state.png") });
    await page.getByRole("button", { name: "Retry Connection" }).click();
    await expect(page.getByText("YTMusic Desktop Studio")).toBeVisible();

    // Normal state
    await page.getByText("Normal").click();
    await expect(page.getByText("YTMusic Desktop Studio")).toBeVisible();
  });

  test("Mockup 2 (Editorial Swiss Zen) renders correctly and enters Zen mode", async ({ page }) => {
    await page.goto("/?mock");

    await page.getByText("Mockup 2: Editorial Swiss Zen").click();

    await expect(page.getByText("Curation")).toBeVisible();
    await expect(page.getByText("Pinned:")).toBeVisible();
    await expect(page.getByText("FEATURED RECORDING")).toBeVisible();

    await page.screenshot({ path: path.join(artifactsDir, "mockup-2-editorial-zen.png") });

    // Enter Zen mode via button
    await page.getByRole("button", { name: "Zen Focus", exact: false }).first().click();
    await expect(page.getByText("KINETIC LYRIC FLOW")).toBeVisible();
    await page.screenshot({ path: path.join(artifactsDir, "mockup-2-zen-focus-mode.png") });

    // Test responsive reflow at 768px in Zen mode
    await page.setViewportSize({ width: 768, height: 900 });
    await expect(page.getByText("KINETIC LYRIC FLOW")).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 940 });

    // Exit Zen mode via Escape key
    await page.keyboard.press("Escape");
    await expect(page.getByText("FEATURED RECORDING")).toBeVisible();

    // Test Enter Zen mode via Z key shortcut
    await page.keyboard.press("KeyZ");
    await expect(page.getByText("KINETIC LYRIC FLOW")).toBeVisible();
    await page.getByRole("button", { name: "Close Zen Mode", exact: false }).click();
    await expect(page.getByText("FEATURED RECORDING")).toBeVisible();
  });

  test("Anti-Slop Audit Matrix modal opens and displays full checklist", async ({ page }) => {
    await page.goto("/?mock");

    await page.getByRole("button", { name: "Anti-Slop Audit Matrix" }).click();

    await expect(page.getByText("Anti-Slop UI Standard (Part 1 & 2)")).toBeVisible();
    await expect(page.getByText("Anti-Slop UX Standard")).toBeVisible();
    await expect(page.getByText("Anti-Slop Performance Standard")).toBeVisible();

    await page.waitForTimeout(300);

    await page.screenshot({ path: path.join(artifactsDir, "anti-slop-audit-matrix.png") });

    await page.getByRole("button", { name: "Close Verification Matrix" }).click();
    await expect(page.getByText("Anti-Slop UI Standard (Part 1 & 2)")).not.toBeVisible();
  });

  test("Theme toggles cycle through dark, oled, and light with correct attributes", async ({ page }) => {
    await page.goto("/?mock");

    const shell = page.locator(".mock-app-shell");
    await expect(shell).toHaveAttribute("data-theme", "dark");

    const themeToggle = page.getByLabel(/Toggle theme/i);
    await themeToggle.click();
    await expect(shell).toHaveAttribute("data-theme", "oled");

    await themeToggle.click();
    await expect(shell).toHaveAttribute("data-theme", "light");

    await themeToggle.click();
    await expect(shell).toHaveAttribute("data-theme", "dark");
  });
});
