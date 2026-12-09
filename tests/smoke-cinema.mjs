import { chromium } from "playwright";

const BASE = "https://yktpulse.github.io/yktpulse-cinema/";
const EXPECTED_BUILD = "20261209k";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(30000);

try {
  let deployed = false;
  for (let attempt = 0; attempt < 18; attempt++) {
    try {
      const response = await page.request.get(BASE, { timeout: 10000 });
      if (response.ok()) {
        const html = await response.text();
        if (html.includes("live-search.js?v=" + EXPECTED_BUILD)) { deployed = true; break; }
      }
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
  const mobilePageErrors = [];
  mobile.on("pageerror", error => mobilePageErrors.push(error.message));
  await mobile.goto(BASE + "?ci=20261209c", { waitUntil: "domcontentloaded" });
  const mobileSearch = mobile.locator("#search");
  await mobileSearch.waitFor();
  const searchBox = await mobileSearch.boundingBox();
  const quicknavBox = await mobile.locator(".quicknav").boundingBox();
  const portalBox = await mobile.locator(".portal-value").boundingBox();
  if (!searchBox || !quicknavBox || !portalBox) throw new Error("Mobile homepage search/navigation layout is missing.");
  const searchToNavGap = quicknavBox.y - (searchBox.y + searchBox.height);
  const navToSectionGap = portalBox.y - (quicknavBox.y + quicknavBox.height);
  console.log("MOBILE_LAYOUT_GAPS", JSON.stringify({ searchToNavGap, navToSectionGap }));
  if (searchToNavGap < 10 || searchToNavGap > 16 || navToSectionGap < 16 || navToSectionGap > 22) {
    throw new Error("Mobile homepage has excessive vertical spacing around navigation: " + JSON.stringify({ searchToNavGap, navToSectionGap }));
  }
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
  await mobileSearch.fill("Капернаум");
  const capernaumResult = mobile.locator(".live-result").filter({ hasText: "Капернаум" }).first();
  await capernaumResult.waitFor({ timeout: 20000 });
  const capernaumRow = await capernaumResult.evaluate(el => ({
    text: el.innerText,
    mediaType: el.dataset.mediaType,
    id: el.dataset.itemId
  }));
  const clickDiagnostics = await capernaumResult.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    return {
      html: el.outerHTML,
      href: el.getAttribute("href"),
      onclick: typeof el.onclick,
      disabled: el.disabled,
      pointerEvents: getComputedStyle(el).pointerEvents,
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      topElement: document.elementFromPoint(x, y)?.outerHTML?.slice(0, 240) || ""
    };
  });
  console.log("MOBILE_CAPERNAUM_RESULT", JSON.stringify({ ...capernaumRow, clickDiagnostics }));
  if (capernaumRow.mediaType !== "movie" || capernaumRow.id !== "517814") {
    throw new Error("Homepage search returned the wrong Capernaum result: " + JSON.stringify(capernaumRow));
  }
  await capernaumResult.tap();
  await mobile.waitForURL(/title\.html\?type=movie&id=517814/, { waitUntil: "domcontentloaded", timeout: 15000 })
    .catch(async error => {
      console.log("CAPERNAUM_CLICK_DIAGNOSTICS", JSON.stringify({
        url: mobile.url(),
        pageErrors: mobilePageErrors,
        panelText: await mobile.locator("#liveResults").innerText().catch(() => "")
      }));
      throw error;
    });
  console.log("MOBILE_CAPERNAUM_NAVIGATION_OK");
  await mobile.close();

  // A homepage catalogue card must resolve to the exact same TMDB identity as
  // a live-search result before the source runtime is launched.
  const homepageCard = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  });
  await homepageCard.goto(BASE + "?ci=homepage-catalog-playback-20261209i", { waitUntil: "domcontentloaded" });
  const featuredCapernaum = homepageCard.locator("#recommendationsGrid .movie").filter({ hasText: "Капернаум" }).first();
  await featuredCapernaum.waitFor({ timeout: 20000 });
  await featuredCapernaum.tap();
  await homepageCard.waitForFunction(() => location.pathname.endsWith("/title.html") && new URLSearchParams(location.search).get("type") === "movie" && new URLSearchParams(location.search).get("id") === "517814", null, { timeout: 25000 });
  await homepageCard.locator("#watchHubPrompt").waitFor();
  await homepageCard.waitForFunction(() => {
    const frame = document.querySelector("iframe[title='YKTPULSE source runtime']");
    if (!frame) return false;
    try { return new URL(frame.src).searchParams.get("tmdb") === "517814"; }
    catch { return false; }
  }, null, { timeout: 30000 });
  const homepagePlaybackContext = await homepageCard.evaluate(() => ({
    title: document.querySelector(".hero h1")?.textContent?.trim() || "",
    tmdbId: new URL(document.querySelector("iframe[title='YKTPULSE source runtime']").src).searchParams.get("tmdb"),
    runtimeCount: document.querySelectorAll("iframe[title='YKTPULSE source runtime']").length,
    playerPrompt: document.querySelector("#watchHubPrompt")?.textContent?.trim() || ""
  }));
  if (homepagePlaybackContext.title !== "Капернаум" || homepagePlaybackContext.tmdbId !== "517814" || homepagePlaybackContext.runtimeCount !== 1) {
    throw new Error("Homepage card did not use the canonical search/player context: " + JSON.stringify(homepagePlaybackContext));
  }
  console.log("HOMEPAGE_CARD_CANONICAL_PLAYER_OK", JSON.stringify(homepagePlaybackContext));
  await homepageCard.close();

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
  const searchPosterUrl = await firstResult.locator("img").getAttribute("src");
  if (!searchPosterUrl) throw new Error("Search result has no poster URL.");
  const searchPosterResponse = await page.request.get(searchPosterUrl, { timeout: 15000 });
  if (!searchPosterResponse.ok() || !(searchPosterResponse.headers()["content-type"] || "").startsWith("image/")) {
    throw new Error("TMDB image proxy failed: " + searchPosterResponse.status() + " " + searchPosterUrl);
  }
  console.log("SEARCH_POSTER_OK", searchPosterResponse.status());

  const generalRow = await firstResult.evaluate(el => ({
    text: el.innerText,
    mediaType: el.dataset.mediaType,
    id: el.dataset.itemId,
    href: el.getAttribute("href")
  }));
  console.log("DESKTOP_GENERAL_RESULT", JSON.stringify(generalRow));
  if (generalRow.mediaType !== "movie" || generalRow.id !== "961") {
    throw new Error("Desktop search returned the wrong The General result: " + JSON.stringify(generalRow));
  }
  await firstResult.click();
  await page.waitForURL(/title\.html\?type=movie&id=961/, { waitUntil: "domcontentloaded" });
  const poster = page.locator("img.poster");
  await poster.waitFor();
  await page.waitForFunction(() => {
    const img = document.querySelector("img.poster");
    return !!img && img.complete && img.naturalWidth > 0;
  });
  const titlePosterUrl = await poster.getAttribute("src");
  if (!titlePosterUrl) throw new Error("Title page poster has no source URL.");
  const titlePosterResponse = await page.request.get(titlePosterUrl, { timeout: 15000 });
  if (!titlePosterResponse.ok() || !(titlePosterResponse.headers()["content-type"] || "").startsWith("image/")) {
    throw new Error("Title poster proxy failed: " + titlePosterResponse.status() + " " + titlePosterUrl);
  }
  console.log("TITLE_POSTER_OK", titlePosterResponse.status());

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
  }, { timeout: 35000 });
  const capernaumStatus = await capernaum.locator("#watchHubPrompt").textContent();
  console.log("CAPERNAUM_SEARCH_SETTLED", capernaumStatus);

  const additionalSearch = capernaum.locator(".watch-hub-option").filter({ hasText: "Запустить поиск" }).first();
  if (await additionalSearch.count()) {
    await additionalSearch.click();
    await capernaum.waitForFunction(() => {
      const value = document.querySelector("#watchHubPrompt")?.textContent?.trim() || "";
      return value && !["Подготовка источника", "Поиск выполняется", "Поиск запущен"].includes(value);
    }, null, { timeout: 55000 });
    console.log("CAPERNAUM_PROVIDER_LAUNCH_SETTLED", await capernaum.locator("#watchHubPrompt").textContent());
  }

  await capernaum.close();

  // Exercise the real Online Mod component on a title the user confirmed works
  // in the original Lampa environment. A successful CI run requires the
  // provider to return selectable variants or a playable stream, not just
  // the generic "search launched" message.
  const lookup = await page.request.get(
    "https://yktpulse-cinema.vercel.app/api/3/search/multi?" +
    new URLSearchParams({ query: "Плетёный муж", language: "ru-RU", include_adult: "false" }),
    { timeout: 20000 }
  );
  if (!lookup.ok()) throw new Error("Could not resolve Pleteny Muzh in TMDB: " + lookup.status());
  const lookupData = await lookup.json();
  const wanted = (lookupData.results || []).find(item =>
    item.media_type === "movie" &&
    String(item.title || "").toLocaleLowerCase("ru") === "плетёный муж"
  );
  if (!wanted) throw new Error("Плетёный муж was not found in TMDB search results.");

  const pluginPage = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await pluginPage.goto(BASE + "title.html?type=movie&id=" + wanted.id + "&ci=online-mod-e2e", { waitUntil: "domcontentloaded" });
  await pluginPage.locator("#watchHubPrompt").waitFor();
  const launch = pluginPage.locator(".watch-hub-option").filter({ hasText: "Запустить поиск" }).first();
  await launch.waitFor({ timeout: 55000 });
  await launch.click();
  await pluginPage.waitForFunction(() => {
    const prompt = document.querySelector("#watchHubPrompt")?.textContent?.trim() || "";
    const choices = document.querySelector(".ykt-lampa-native .ykt-lampa-options button");
    const video = document.querySelector("#watchHubFrame video, #watchHubFrame iframe, #watchHubFrame .ykt-artplayer");
    const failed = /Источник не вернул видеопоток|Не удалось запустить поиск|Источник не поддерживает встроенное воспроизведение|Не удалось подготовить поиск/i.test(prompt);
    return !!choices || !!video || failed;
  }, null, { timeout: 60000 });
  let pluginState = await pluginPage.evaluate(() => ({
    prompt: document.querySelector("#watchHubPrompt")?.textContent || "",
    choices: document.querySelectorAll(".ykt-lampa-native .ykt-lampa-options button").length,
    video: !!document.querySelector("#watchHubFrame video, #watchHubFrame iframe, #watchHubFrame .ykt-artplayer")
  }));
  console.log("ONLINE_MOD_E2E", JSON.stringify(pluginState));
  if (!pluginState.choices && !pluginState.video) {
    throw new Error("Online Mod did not return selectable video variants or a playable stream: " + JSON.stringify(pluginState));
  }

  // Follow the first available variant/voice choice through to the actual
  // YKTPULSE video element. A list of variants alone is not playback success.
  for (let step = 0; step < 4 && !pluginState.video; step++) {
    const choice = pluginPage.locator(".ykt-lampa-native .ykt-lampa-options button:not([disabled])").first();
    if (!(await choice.count())) break;
    const previousPrompt = await pluginPage.locator("#watchHubPrompt").textContent();
    const previousChoices = (await pluginPage.locator(".ykt-lampa-native .ykt-lampa-options button:not([disabled])").allTextContents()).join("|");
    await choice.click();
    try {
      await pluginPage.waitForFunction(({ previous, choices }) => {
        const prompt = document.querySelector("#watchHubPrompt")?.textContent || "";
        const currentChoices = Array.from(document.querySelectorAll(".ykt-lampa-native .ykt-lampa-options button:not([disabled])"))
          .map(node => node.textContent.trim()).join("|");
        return !!document.querySelector("#watchHubFrame video, #watchHubFrame iframe, #watchHubFrame .ykt-artplayer") ||
          (currentChoices && currentChoices !== choices) ||
          (prompt && prompt !== previous && !/Выберите видео|Выберите вариант/.test(prompt)) ||
          /Источник не поддерживает|не удалось запустить|не вернул видеопоток/i.test(prompt);
      }, { previous: previousPrompt, choices: previousChoices }, { timeout: 30000 });
    } catch {}
    pluginState = await pluginPage.evaluate(() => ({
      prompt: document.querySelector("#watchHubPrompt")?.textContent || "",
      choices: document.querySelectorAll(".ykt-lampa-native .ykt-lampa-options button:not([disabled])").length,
      video: !!document.querySelector("#watchHubFrame video, #watchHubFrame iframe, #watchHubFrame .ykt-artplayer")
    }));
    console.log("ONLINE_MOD_SELECTION_" + (step + 1), JSON.stringify(pluginState));
  }
  if (!pluginState.video) {
    throw new Error("Online Mod returned choices but did not hand a playable stream to YKTPULSE: " + JSON.stringify(pluginState));
  }
  const embeddedVideo = pluginPage.locator("#watchHubFrame video.ykt-player-video").first();
  if (await embeddedVideo.count()) {
    await embeddedVideo.waitFor();
    await embeddedVideo.evaluate(v => new Promise((resolve, reject) => {
      if (v.readyState < 1) {
        v.addEventListener("loadedmetadata", resolve, { once: true });
        v.addEventListener("error", () => reject(new Error("Online Mod stream failed to load metadata")), { once: true });
        setTimeout(() => reject(new Error("Online Mod stream metadata timed out")), 30000);
      } else resolve();
    }));
    const playback = await embeddedVideo.evaluate(v => new Promise(resolve => {
      const started = Date.now();
      v.muted = true;
      v.play().catch(() => {});
      const poll = () => {
        if (v.readyState >= 2 && v.currentTime > 0) {
          resolve({ ok: true, currentTime: v.currentTime, readyState: v.readyState });
        } else if (Date.now() - started > 45000) {
          resolve({ ok: false, currentTime: v.currentTime, readyState: v.readyState, paused: v.paused, error: v.error?.code || null });
        } else setTimeout(poll, 500);
      };
      poll();
    }));
    console.log("ONLINE_MOD_VIDEO_PLAYBACK", JSON.stringify(playback));
    if (!playback.ok) throw new Error("Online Mod stream did not advance in the embedded player: " + JSON.stringify(playback));
  }
  await pluginPage.close();
} finally {
  await browser.close();
}
