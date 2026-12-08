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

  // Mobile Safari-sized viewport: verify Enter submits search and results stay inside the screen.
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true
  });
  await mobile.goto(BASE + "?ci=20261208n", { waitUntil: "domcontentloaded" });
  const mobileSearch = mobile.locator("#search");
  await mobileSearch.waitFor();
  await mobileSearch.fill("Генерал");
  await mobileSearch.press("Enter");
  const mobileResult = mobile.locator(".live-result").first();
  await mobileResult.waitFor({ timeout: 15000 });
  const mobilePanel = mobile.locator("#liveResults");
  const mobileBox = await mobilePanel.boundingBox();
  if (!mobileBox || mobileBox.x < 0 || mobileBox.x + mobileBox.width > 390 || mobileBox.y < 0 || mobileBox.y > 844) {
    throw new Error("Mobile search panel is outside the visible viewport: " + JSON.stringify(mobileBox));
  }
  await mobile.waitForFunction(() => {
    const img = document.querySelector(".live-result img");
    return !!img && img.complete && img.naturalWidth > 0;
  });
  console.log("MOBILE_SEARCH_OK");
  await mobile.close();

  await page.goto(BASE + "?ci=20261208n", { waitUntil: "domcontentloaded" });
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

  const video = page.locator("video.ykt-player-video");
  await video.waitFor({ timeout: 45000 });
  await video.evaluate(v => new Promise((resolve, reject) => {
    if (v.readyState >= 1) return resolve();
    v.addEventListener("loadedmetadata", resolve, { once: true });
    v.addEventListener("error", () => reject(new Error("Native video failed to load metadata: " + (v.error?.message || v.error?.code || "unknown"))), { once: true });
    setTimeout(() => reject(new Error("Native video metadata timed out")), 45000);
  }));
  const state = await video.evaluate(v => new Promise(resolve => {
    const started = Date.now();
    v.muted = true;
    v.play().catch(() => {});
    const poll = () => {
      if (v.readyState >= 2 && v.currentTime > 0) {
        resolve({ ok: true, readyState: v.readyState, currentTime: v.currentTime, duration: Number.isFinite(v.duration) ? v.duration : null });
      } else if (Date.now() - started > 60000) {
        resolve({ ok: false, readyState: v.readyState, currentTime: v.currentTime, duration: Number.isFinite(v.duration) ? v.duration : null, paused: v.paused, currentSrc: v.currentSrc, error: v.error?.code || null });
      } else {
        setTimeout(poll, 500);
      }
    };
    poll();
  }));
  if (!state.ok) throw new Error("Native video loaded but playback did not advance: " + JSON.stringify(state));
  console.log("VIDEO_PLAYBACK_OK");

  // A commercial title with no public-domain copy must settle to a clear status, not spin forever.
  const capernaum = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await capernaum.goto(BASE + "title.html?type=movie&id=517814&ci=20261208n", { waitUntil: "domcontentloaded" });
  await capernaum.locator("#watchHubPrompt").waitFor();
  await capernaum.waitForFunction(() => {
    const value = document.querySelector("#watchHubPrompt")?.textContent?.trim() || "";
    return value && !["Подбираем источники…", "Поиск источников…", "Проверяем источники…"].includes(value);
  }, { timeout: 20000 });
  const capernaumStatus = await capernaum.locator("#watchHubPrompt").textContent();
  console.log("CAPERNAUM_SEARCH_SETTLED", capernaumStatus);

  // Verify that all nine user-requested Lampa URLs receive an explicit load state.
  const lampaFrame = capernaum.locator('iframe[title="YKTPULSE source runtime"]');
  await lampaFrame.waitFor({ timeout: 20000 });
  const iframeDiagnostics = await lampaFrame.evaluate(frame => ({
    src: frame.src,
    hasLampa: !!frame.contentWindow.Lampa,
    hasPluginManager: !!frame.contentWindow.Lampa?.Plugins,
    bridgeLoaded: !!frame.contentWindow.__yktpulseBridgeLoaded,
    bridgeScript: [...frame.contentDocument.scripts].map(x => x.src).find(x => x.includes("yktpulse-bridge"))
  }));
  console.log("LAMPA_IFRAME_DIAGNOSTICS", JSON.stringify(iframeDiagnostics));
  const lampaReport = await capernaum.evaluate(async () => {
    return await window.YKTPULSEPlayer.refreshLampa({
      tmdbId: "517814", type: "movie", title: "Capernaum",
      originalTitle: "Capernaum", year: "2018"
    });
  });
  console.log("LAMPA_PLUGIN_REPORT", JSON.stringify(lampaReport));
  const pluginStatuses = lampaReport.lampaStatus?.pluginStatuses || [];
  if (pluginStatuses.length !== 9) {
    throw new Error("Expected nine Lampa plugin diagnostics, got " + pluginStatuses.length);
  }
  const unresolved = pluginStatuses.filter(x => !["loaded", "error", "blocked", "timeout"].includes(x.status));
  if (unresolved.length) {
    throw new Error("Lampa plugin statuses did not settle: " + JSON.stringify(unresolved));
  }
  console.log("LAMPA_PLUGIN_DIAGNOSTICS_OK", JSON.stringify(pluginStatuses.map(x => ({ name: x.name, status: x.status }))));
  await capernaum.close();
} finally {
  await browser.close();
}
