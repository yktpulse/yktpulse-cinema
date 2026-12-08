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
  const playButton = archiveFrame.locator('[aria-label*="Play"], .jw-icon-display, .vjs-big-play-button').first();
  if (await playButton.count()) {
    try { await playButton.click({ timeout: 5000 }); } catch {}
  }
  await page.waitForFunction(() => {
    const frame = document.querySelector("iframe.ykt-player-iframe");
    if (!frame) return false;
    try {
      const video = frame.contentDocument?.querySelector("video");
      return !!video && video.readyState >= 2 && video.currentTime > 0;
    } catch { return false; }
  }, { timeout: 60000 }).catch(async () => {
    const state = await video.evaluate(v => ({
      readyState: v.readyState,
      currentTime: v.currentTime,
      duration: Number.isFinite(v.duration) ? v.duration : null,
      paused: v.paused,
      currentSrc: v.currentSrc
    }));
    throw new Error("Archive iframe loaded, but video playback did not advance: " + JSON.stringify(state));
  });
  console.log("VIDEO_PLAYBACK_OK");
} finally {
  await browser.close();
}
