import { chromium } from "playwright";

const BASE = "https://yktpulse.github.io/yktpulse-cinema/";
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: 1440, height: 1000 }
});
page.setDefaultTimeout(30000);

try {
  const lookup = await page.request.get(
    "https://yktpulse-cinema.vercel.app/api/3/search/multi?" +
    new URLSearchParams({ query: "Плетёный муж", language: "ru-RU", include_adult: "false" }),
    { timeout: 20000 }
  );
  if (!lookup.ok()) throw new Error("TMDB lookup failed: " + lookup.status());
  const data = await lookup.json();
  const wanted = (data.results || []).find(item =>
    item.media_type === "movie" &&
    String(item.title || "").toLocaleLowerCase("ru") === "плетёный муж"
  );
  if (!wanted) throw new Error("Плетёный муж was not found in TMDB.");

  await page.goto(BASE + "title.html?type=movie&id=" + wanted.id + "&ci=desktop-chromium-20261209", {
    waitUntil: "domcontentloaded"
  });
  await page.locator("#watchHubPrompt").waitFor();
  await page.waitForFunction(() => {
    const frame = document.querySelector("iframe[title='YKTPULSE source runtime']");
    return !!frame && getComputedStyle(frame).visibility !== "hidden" &&
      Number(getComputedStyle(frame).opacity) > 0;
  }, null, { timeout: 60000 });

  const launcher = page.locator(".watch-hub-option").filter({ hasText: "Запустить поиск" }).first();
  await launcher.waitFor({ timeout: 60000 });
  await launcher.click();

  await page.waitForFunction(() => {
    const prompt = document.querySelector("#watchHubPrompt")?.textContent || "";
    return !!document.querySelector(".ykt-lampa-native .ykt-lampa-options button") ||
      !!document.querySelector("#watchHubFrame video, #watchHubFrame iframe, #watchHubFrame .ykt-artplayer") ||
      /Источник не вернул видеопоток|Не удалось запустить поиск|Источник не поддерживает встроенное воспроизведение|Не удалось подготовить поиск/i.test(prompt);
  }, null, { timeout: 60000 });

  let state = await page.evaluate(() => ({
    prompt: document.querySelector("#watchHubPrompt")?.textContent || "",
    choices: document.querySelectorAll(".ykt-lampa-native .ykt-lampa-options button:not([disabled])").length,
    video: !!document.querySelector("#watchHubFrame video, #watchHubFrame iframe, #watchHubFrame .ykt-artplayer"),
    iframeVisibility: (() => {
      const frame = document.querySelector("iframe[title='YKTPULSE source runtime']");
      return frame ? getComputedStyle(frame).visibility : "missing";
    })()
  }));
  console.log("DESKTOP_CHROMIUM_ONLINE_MOD_START", JSON.stringify(state));

  for (let step = 0; step < 4 && !state.video; step++) {
    const choice = page.locator(".ykt-lampa-native .ykt-lampa-options button:not([disabled])").first();
    if (!(await choice.count())) break;
    const previousPrompt = await page.locator("#watchHubPrompt").textContent();
    const previousChoices = (await page.locator(".ykt-lampa-native .ykt-lampa-options button:not([disabled])").allTextContents()).join("|");
    await choice.click();
    try {
      await page.waitForFunction(({ previous, choices }) => {
        const prompt = document.querySelector("#watchHubPrompt")?.textContent || "";
        const currentChoices = Array.from(document.querySelectorAll(".ykt-lampa-native .ykt-lampa-options button:not([disabled])"))
          .map(node => node.textContent.trim()).join("|");
        return !!document.querySelector("#watchHubFrame video, #watchHubFrame iframe, #watchHubFrame .ykt-artplayer") ||
          (currentChoices && currentChoices !== choices) ||
          (prompt && prompt !== previous && !/Выберите видео|Выберите вариант/.test(prompt)) ||
          /Источник не поддерживает|не удалось запустить|не вернул видеопоток/i.test(prompt);
      }, { previous: previousPrompt, choices: previousChoices }, { timeout: 30000 });
    } catch {}
    state = await page.evaluate(() => ({
      prompt: document.querySelector("#watchHubPrompt")?.textContent || "",
      choices: document.querySelectorAll(".ykt-lampa-native .ykt-lampa-options button:not([disabled])").length,
      video: !!document.querySelector("#watchHubFrame video, #watchHubFrame iframe, #watchHubFrame .ykt-artplayer")
    }));
    console.log("DESKTOP_CHROMIUM_ONLINE_MOD_STEP_" + (step + 1), JSON.stringify(state));
  }

  if (!state.video) throw new Error("WebKit did not receive a playable stream from Online Mod: " + JSON.stringify(state));

  const video = page.locator("#watchHubFrame video.ykt-player-video").first();
  if (await video.count()) {
    await video.waitFor();
    await video.evaluate(v => new Promise((resolve, reject) => {
      if (v.readyState >= 1) return resolve();
      v.addEventListener("loadedmetadata", resolve, { once: true });
      v.addEventListener("error", () => reject(new Error("WebKit video metadata failed: " + (v.error?.code || "unknown"))), { once: true });
      setTimeout(() => reject(new Error("WebKit video metadata timeout")), 45000);
    }));
    const playback = await video.evaluate(v => new Promise(resolve => {
      const started = Date.now();
      v.muted = true;
      v.play().catch(() => {});
      const poll = () => {
        if (v.readyState >= 2 && v.currentTime > 0) resolve({ ok: true, currentTime: v.currentTime, readyState: v.readyState });
        else if (Date.now() - started > 45000) resolve({ ok: false, currentTime: v.currentTime, readyState: v.readyState, error: v.error?.code || null });
        else setTimeout(poll, 500);
      };
      poll();
    }));
    console.log("DESKTOP_CHROMIUM_ONLINE_MOD_PLAYBACK", JSON.stringify(playback));
    if (!playback.ok) throw new Error("WebKit received video but playback did not advance: " + JSON.stringify(playback));
  } else {
    console.log("DESKTOP_CHROMIUM_ONLINE_MOD_EMBED", "Stream opened in provider iframe; native video element not used");
  }

  console.log("DESKTOP_CHROMIUM_ONLINE_MOD_OK");
} finally {
  await browser.close();
}
