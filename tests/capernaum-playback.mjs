import { chromium } from "playwright";
import { webkit } from "playwright";

const BASE = "https://yktpulse.github.io/yktpulse-cinema/";
const TMDB_ID = "517814";

async function testCapernaum(engine, label) {
  const browser = await engine.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    isMobile: label === "WEBKIT"
  });
  page.setDefaultTimeout(30000);

  try {
    await page.goto(BASE + "title.html?type=movie&id=" + TMDB_ID + "&ci=capernaum-playback-20261209", {
      waitUntil: "domcontentloaded"
    });
    await page.locator("#watchHubPrompt").waitFor();
    await page.waitForFunction(() => {
      const frame = document.querySelector("iframe[title='YKTPULSE source runtime']");
      return !!frame && getComputedStyle(frame).visibility !== "hidden" &&
        Number(getComputedStyle(frame).opacity) > 0;
    }, null, { timeout: 60000 });

    const title = await page.locator(".hero h1").textContent();
    if (!/Капернаум/i.test(title || "")) {
      throw new Error(label + ": opened the wrong title: " + String(title));
    }
    await page.waitForFunction(() => {
      const frame = document.querySelector("iframe[title='YKTPULSE source runtime']");
      if (!frame) return false;
      try { return new URL(frame.src).searchParams.get("imdbId") === "tt8267604"; }
      catch { return false; }
    }, null, { timeout: 30000 });

    const launchers = page.locator(".watch-hub-option").filter({ hasText: "Запустить поиск" });
    await launchers.first().waitFor({ timeout: 60000 });
    const launcherCount = await launchers.count();
    const launcherNames = await launchers.allTextContents();
    console.log(label + "_CAPERNAUM_SOURCES", JSON.stringify({ launcherCount, launcherNames }));

    const video = page.locator("#watchHubFrame video.ykt-player-video").first();
    let videoStarted = false;
    for (let sourceIndex = 0; sourceIndex < Math.min(launcherCount, 8) && !videoStarted; sourceIndex++) {
      const launcher = page.locator(".watch-hub-option").filter({ hasText: "Запустить поиск" }).nth(sourceIndex);
      await launcher.click();
      const deadline = Date.now() + 35000;
      while (Date.now() < deadline && !videoStarted) {
        if (await video.count()) {
          try {
            await video.waitFor({ state: "attached", timeout: 1000 });
            videoStarted = true;
            break;
          } catch {}
        }
        const choices = page.locator(".ykt-lampa-native .ykt-lampa-options button:not([disabled])");
        if (await choices.count()) {
          await choices.first().click();
          await page.waitForTimeout(1000);
        } else {
          await page.waitForTimeout(1000);
        }
      }
      if (!videoStarted) {
        const diagnostics = await page.evaluate(() => ({
          prompt: document.querySelector("#watchHubPrompt")?.textContent || "",
          caption: document.querySelector("#watchHubCaption")?.textContent || "",
          nativeChoices: Array.from(document.querySelectorAll(".ykt-lampa-native .ykt-lampa-options button:not([disabled])")).map(x => x.innerText),
          playerText: document.querySelector("#watchHubFrame")?.innerText || ""
        }));
        console.log(label + "_CAPERNAUM_SOURCE_" + (sourceIndex + 1), JSON.stringify(diagnostics));
      }
    }
    if (!videoStarted) {
      const diagnostics = await page.evaluate(() => ({
        prompt: document.querySelector("#watchHubPrompt")?.textContent || "",
        caption: document.querySelector("#watchHubCaption")?.textContent || "",
        sourceOptions: document.querySelector("#watchHubMatches")?.innerText || ""
      }));
      throw new Error(label + ": none of the available sources returned a Capernaum video: " + JSON.stringify(diagnostics));
    }
    await video.waitFor({ timeout: 15000 });
    await video.evaluate(v => new Promise((resolve, reject) => {
      if (v.readyState >= 1) return resolve();
      v.addEventListener("loadedmetadata", resolve, { once: true });
      v.addEventListener("error", () => reject(new Error("Video metadata failed: " + (v.error?.code || "unknown"))), { once: true });
      setTimeout(() => reject(new Error("Video metadata timed out")), 45000);
    }));

    const playback = await video.evaluate(v => new Promise(resolve => {
      const started = Date.now();
      v.muted = true;
      v.play().catch(() => {});
      const poll = () => {
        if (v.readyState >= 2 && v.currentTime > 0) {
          resolve({ ok: true, currentTime: v.currentTime, readyState: v.readyState });
        } else if (Date.now() - started > 45000) {
          resolve({ ok: false, currentTime: v.currentTime, readyState: v.readyState, error: v.error?.code || null });
        } else setTimeout(poll, 500);
      };
      poll();
    }));

    console.log(label + "_CAPERNAUM_PLAYBACK", JSON.stringify({ title: title.trim(), tmdbId: TMDB_ID, ...playback }));
    if (!playback.ok) throw new Error(label + ": Capernaum video did not start: " + JSON.stringify(playback));
  } finally {
    await browser.close();
  }
}

await testCapernaum(webkit, "WEBKIT");
await testCapernaum(chromium, "CHROMIUM");
console.log("CAPERNAUM_PLAYBACK_OK");
