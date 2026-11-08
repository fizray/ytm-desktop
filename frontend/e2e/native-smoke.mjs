import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";

const root = resolve("..");
await mkdir(resolve(root, "artifacts"), { recursive: true });
const child = spawn(
  resolve(root, process.env.YTM_TEST_BINARY || "build/bin/ytmusic-desktop.exe"),
  [
    "--data-dir",
    resolve(root, "artifacts/native-profile"),
    "--debug-port",
    "9227",
  ],
  { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
);
let output = "";
child.stdout.on("data", (d) => {
  output += d;
});
child.stderr.on("data", (d) => {
  output += d;
});
let browser;
try {
  for (let n = 0; n < 40; n++) {
    try {
      browser = await chromium.connectOverCDP("http://127.0.0.1:9227");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  if (!browser) throw new Error(`Native WebView2 did not start: ${output}`);
  const context = browser.contexts()[0];
  const page =
    context.pages().find((p) => p.url().includes("wails.localhost")) ??
    context.pages()[0];
  if (!page) throw new Error("Native application page missing");
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page
    .getByRole("heading", { name: "Temukan alunan berikutnya." })
    .waitFor({ timeout: 15000 });
  await page
    .getByRole("textbox", { name: "Cari musik" })
    .fill("Radiohead Let Down");
  await page.getByRole("textbox", { name: "Cari musik" }).press("Enter");
  await page
    .locator(".search-filters label")
    .filter({ hasText: /^Lagu$/ })
    .click();
  await page.locator(".track-row").first().waitFor({ timeout: 20000 });
  await page.locator('audio[data-active="true"]').evaluate((a) => {
    a.muted = true;
  });
  await page
    .locator(".track-row")
    .first()
    .getByRole("button", { name: /^Putar / })
    .click();
  await page.waitForFunction(
    () => document.querySelector('audio[data-active="true"]')?.currentTime > 2,
    undefined,
    { timeout: 45000 },
  );
  await page.screenshot({ path: resolve(root, "artifacts/native-wails.png") });
  const windowAPI = String.raw`Add-Type -TypeDefinition 'using System; using System.Text; using System.Runtime.InteropServices; public class NativeMusicWindow { public delegate bool Callback(IntPtr h, IntPtr l); [DllImport("user32.dll")] public static extern bool EnumWindows(Callback callback, IntPtr l); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder text, int n); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n); public static IntPtr Find(int pid) { IntPtr result=IntPtr.Zero; EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);var text=new StringBuilder(256);GetWindowText(h,text,256);if(p==pid && text.ToString()=="YouTube Music Desktop"){result=h;return false;}return true;},IntPtr.Zero);return result; } }'; `;
  const handle = execFileSync(
    "pwsh.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      windowAPI + `[NativeMusicWindow]::Find(${child.pid}).ToInt64()`,
    ],
    { windowsHide: true, encoding: "utf8" },
  ).trim();
  if (!/^\d+$/.test(handle) || handle === "0")
    throw new Error("Native app window handle missing");
  const hidden = execFileSync(
    "pwsh.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      windowAPI +
        `[NativeMusicWindow]::PostMessage([IntPtr]${handle},0x0010,[IntPtr]::Zero,[IntPtr]::Zero) | Out-Null; Start-Sleep -Milliseconds 300; [NativeMusicWindow]::IsWindowVisible([IntPtr]${handle})`,
    ],
    { windowsHide: true, encoding: "utf8" },
  ).trim();
  if (hidden !== "False")
    throw new Error(`Close did not hide the native window: ${hidden}`);
  const whileHidden = await page
    .locator('audio[data-active="true"]')
    .evaluate((a) => a.currentTime);
  await page.waitForFunction(
    (before) =>
      document.querySelector('audio[data-active="true"]').currentTime >
      before + 1,
    whileHidden,
    { timeout: 10000, polling: 250 },
  );
  await page.locator('audio[data-active="true"]').evaluate((a) => a.pause());
  const result = await page.evaluate(() => ({
    url: location.href,
    title: document.title,
    currentTime: document.querySelector('audio[data-active="true"]')
      .currentTime,
    paused: document.querySelector('audio[data-active="true"]').paused,
    hasIframe: !!document.querySelector("iframe"),
    queue: document.querySelectorAll(".queue-item").length,
    width: innerWidth,
    height: innerHeight,
  }));
  result.errors = errors;
  result.closeHidesWindow = true;
  result.audioContinuesWhileHidden = true;
  await writeFile(
    resolve(root, "artifacts/native-smoke.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result, null, 2));
  await page
    .evaluate(() =>
      fetch("/api/quit", {
        method: "POST",
        headers: {
          "X-YTM-Client": "desktop",
          "Content-Type": "application/json",
        },
        body: "{}",
      }),
    )
    .catch(() => {});
} finally {
  if (browser) await browser.close().catch(() => {});
  if (child.exitCode === null) child.kill();
  await writeFile(resolve(root, "artifacts/native-output.log"), output);
}
