import { chromium } from "playwright";

const BASE = "https://yktpulse.github.io/yktpulse-cinema/";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(30000);

try {
  let deployed = false;
  for (let attempt = 0; attempt < 18; attempt++) {
    try {
      const response = await page.request.get(BASE, { timeout: 10000 });
      if (response.ok()) { deployed = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  if (!deployed) throw new Error("GitHub Pages did not become available in time.");

  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  const search = page.locator("#search");
  await search.waitFor();
  await search.fill("The General");

  const firstResult = page.locator(".live-result").first();
  await firstResult.waitFor();
  await page.waitForFunction(() => {
    const img = document.querySelector(".live-result img");
    return !!img && img.complete && img.naturalWidth > 0;
  });
  console.log("SEARCH_POSTER_OK");

  await firstResult.click();
  await page.waitForURL(/title\.html\?type=movie&id=961/);
  const poster = page.locator("img.poster");
  await poster.waitFor();
  await page.waitForFunction(() => {
    const img = document.querySelector("img.poster");
    return !!img && img.complete && img.naturalWidth > 0;
  });
  console.log("TITLE_POSTER_OK");

  const source = page.locator(".watch-hub-option").filter({ hasText: "Internet Archive" }).first();
  await source.waitFor();
  await source.click();

  const iframe = page.locator("iframe.ykt-player-iframe");
  await iframe.waitFor();
  const src = await iframe.getAttribute("src");
  if (!src?.startsWith("https://archive.org/embed/")) {
    throw new Error("The selected source did not open the official Internet Archive player.");
  }
  console.log("ARCHIVE_IFRAME_OK", src);

  const archiveFrame = page.frameLocator("iframe.ykt-player-iframe");
  const video = archiveFrame.locator("video").first();
  await video.waitFor({ timeout: 45000 });
  await video.evaluate(v => { v.play().catch(() => null); return true; });
  const state = await video.evaluate(v => new Promise(resolve => {
    const started = Date.now();
    const poll = () => {
      if (v.readyState >= 2 && v.currentTime > 0) {
        resolve({ ok: true, readyState: v.readyState, currentTime: v.currentTime, duration: Number.isFinite(v.duration) ? v.duration : null });
      } else if (Date.now() - started > 60000) {
        resolve({ ok: false, readyState: v.readyState, currentTime: v.currentTime, duration: Number.isFinite(v.duration) ? v.duration : null, paused: v.paused, currentSrc: v.currentSrc });
      } else {
        setTimeout(poll, 500);
      }
    };
    poll();
  }));
  if (!state.ok) throw new Error("Archive iframe loaded, but playback did not advance: " + JSON.stringify(state));
  console.log("VIDEO_PLAYBACK_OK");
} finally {
  await browser.close();
}
