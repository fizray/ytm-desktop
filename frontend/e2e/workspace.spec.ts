import { test, expect } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  const statusResponse = await request.get("/api/status", {
    headers: { "X-YTM-Client": "desktop" },
  });
  const status = await statusResponse.json();
  if (status.google.connected || status.lastfm.configured)
    throw new Error(
      "Use a fresh isolated QA profile without connected accounts.",
    );
  const reset = await request.put("/api/state", {
    headers: { "X-YTM-Client": "desktop" },
    data: {
      version: 1,
      queue: [],
      index: -1,
      position: 0,
      volume: 0.7,
      autoplay: true,
      queueOpen: true,
      quality: "highest",
    },
  });
  expect(reset.ok()).toBe(true);
});

test("custom workspace uses real search and keeps queue paused across reload", async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Temukan alunan berikutnya." }),
  ).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Cari musik" }).fill("Radiohead");
  await page.getByRole("textbox", { name: "Cari musik" }).press("Enter");
  await page
    .locator(".search-filters label")
    .filter({ hasText: /^Lagu$/ })
    .click();
  await expect(page.locator(".track-row").first()).toBeVisible({
    timeout: 45000,
  });
  const firstCount = await page.locator(".track-row").count();
  await page
    .getByRole("button", { name: "Muat lebih banyak", exact: true })
    .click();
  await expect
    .poll(() => page.locator(".track-row").count())
    .toBeGreaterThan(firstCount);
  await page
    .locator(".track-row")
    .first()
    .getByRole("button", { name: /^Menu / })
    .click();
  await page
    .getByRole("menuitem", { name: "Tambahkan ke antrean", exact: true })
    .click();
  await expect(page.locator(".queue-item")).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Putar", exact: true }),
  ).toBeEnabled();
  await expect
    .poll(async () => {
      const r = await request.get("/api/state", {
        headers: { "X-YTM-Client": "desktop" },
      });
      return (await r.json()).queue.length;
    })
    .toBe(1);
  await page.reload();
  await expect(page.locator(".queue-item")).toHaveCount(1);
  expect(
    await page
      .locator('audio[data-active="true"]')
      .evaluate((a: HTMLAudioElement) => a.paused && !a.getAttribute("src")),
  ).toBe(true);
  await expect(page.locator(".music-card").first()).toBeVisible({
    timeout: 30000,
  });
  await page.screenshot({ path: "../artifacts/workspace-desktop.png" });
  await page
    .getByRole("button", { name: "Tutup antrean", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("complementary", { name: "Antrean pemutaran" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Buka antrean", exact: true }).click();
  await expect(
    page.getByRole("complementary", { name: "Antrean pemutaran" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 900, height: 700 });
  await page.screenshot({ path: "../artifacts/workspace-narrow.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("real audio stream plays and seeks through the Go relay", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("textbox", { name: "Cari musik" })
    .fill("Radiohead Let Down");
  await page.getByRole("textbox", { name: "Cari musik" }).press("Enter");
  await page
    .locator(".search-filters label")
    .filter({ hasText: /^Lagu$/ })
    .click();
  await expect(page.locator(".track-row").first()).toBeVisible({
    timeout: 45000,
  });
  const targetTrack = page
    .locator(".track-row")
    .filter({ has: page.getByText("Let Down", { exact: true }) })
    .filter({ hasText: "Radiohead" })
    .first();
  await expect(targetTrack).toBeVisible();
  await targetTrack
    .getByRole("button", { name: "Putar Let Down", exact: true })
    .click();
  await expect
    .poll(
      () =>
        page
          .locator('audio[data-active="true"]')
          .evaluate((a: HTMLAudioElement) => a.currentTime),
      { timeout: 45000 },
    )
    .toBeGreaterThan(2);
  const before = await page
    .locator('audio[data-active="true"]')
    .evaluate((a: HTMLAudioElement) => ({
      duration: a.duration,
      error: a.error?.code,
      ready: a.readyState,
    }));
  expect(before.duration).toBeGreaterThan(30);
  expect(before.error).toBeUndefined();
  await page
    .locator('audio[data-active="true"]')
    .evaluate((a: HTMLAudioElement) => {
      a.currentTime = 30;
    });
  await expect
    .poll(
      () =>
        page
          .locator('audio[data-active="true"]')
          .evaluate((a: HTMLAudioElement) => a.currentTime),
      { timeout: 15000 },
    )
    .toBeGreaterThan(31);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  expect(
    await page
      .locator('audio[data-active="true"]')
      .evaluate((a: HTMLAudioElement) => a.paused),
  ).toBe(true);
  await page.screenshot({ path: "../artifacts/playback-live.png" });
});

test("account and provider states are explicit and API rejects arbitrary origins", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Masuk Google", exact: true })
    .last()
    .click();
  await expect(
    page.getByRole("dialog", { name: "Hubungkan akun Google" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Periksa login", exact: true }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Pengaturan", exact: true })
    .first()
    .click();
  await page.getByRole("tab", { name: "Last.fm", exact: true }).click();
  await expect(page.getByLabel("API key Last.fm")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Hubungkan Last.fm", exact: true }),
  ).toBeDisabled();
  await page.screenshot({ path: "../artifacts/settings-lastfm.png" });
  const forbidden = await request.get("/api/status", {
    headers: { Origin: "https://example.com", "X-YTM-Client": "desktop" },
  });
  expect(forbidden.status()).toBe(403);
});
