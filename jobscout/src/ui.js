import * as cheerio from "cheerio";
import { NETWORK_PROXY } from "./store.js";
import path from "node:path";

/**
 * UI interaction for a posting: opens the page in a real Chromium, dismisses
 * known consent widgets, extracts the full job description, saves a screenshot.
 * All failures return {error} — the caller decides whether to skip or abort.
 * Playwright is loaded lazily — the pipeline works without it.
 */
export async function uiInspect(job, { headless = true, screenshot = true } = {}) {
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    return { error: "playwright not installed — run: npm i playwright && npx playwright install chromium" };
  }
  let browser;
  try {
    let browser2;
    try {
      // system Chrome — the bundled Playwright chromium is often absent
      browser2 = await chromium.launch({
        channel: "chrome",
        headless,
        args: process.getuid?.() === 0 ? ["--no-sandbox"] : [],
        ...(NETWORK_PROXY ? { proxy: { server: NETWORK_PROXY } } : {}),
      });
    } catch {
      browser2 = await chromium.launch({
        headless,
        args: process.getuid?.() === 0 ? ["--no-sandbox"] : [],
        ...(NETWORK_PROXY ? { proxy: { server: NETWORK_PROXY } } : {}),
      });
    }
    browser = browser2;
  } catch (error) {
    return { error: `chromium launch failed: ${error.message}` };
  }
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(job.url, { waitUntil: "domcontentloaded", timeout: 45_000 });

    // Known consent widgets only — never a generic has-text('Accept') on arbitrary pages.
    await page
      .click("#onetrust-accept-btn-handler, .cky-btn-allow, #cookiebot-dialog-ok-button", { timeout: 1500 })
      .catch(() => {});
    await page.waitForTimeout(600);

    // ATS links — the real application target behind aggregator listings
    const atsLinks = await page.evaluate(() =>
      [...new Set(
        [...document.querySelectorAll("a[href]")]
          .map((a) => a.href)
          .filter((h) =>
            /job-boards\.greenhouse\.io\/[a-z0-9_-]+\/jobs\/\d+|boards\.greenhouse\.io\/[a-z0-9_-]+\/jobs\/\d+|jobs\.lever\.co\/[a-z0-9_-]+\/|jobs\.ashbyhq\.com\/[a-z0-9_.-]+\/[0-9a-f-]{36}/i.test(h),
          ),
      )],
    );

    const description = await page
      .evaluate(() => {
        const pick = (sel) => document.querySelector(sel)?.innerText?.trim() ?? "";
        return (
          pick("[class*='job__description'], [class*='jobDescription'], [class*='job-description'], [itemprop='description']") ||
          pick("main") ||
          document.body.innerText.slice(0, 6000)
        ).slice(0, 8000);
      })
      .catch(() => "");

    let screenshotPath = null;
    if (screenshot) {
      const slug = `${job.source}-${job.company.replace(/\W+/g, "-").toLowerCase()}-${job.id.replace(/\W+/g, "-").slice(-24)}`;
      screenshotPath = path.posix.join("ui", `${slug}.png`);
      await page.screenshot({ path: `${screenshotPath}`, fullPage: false });
      screenshotPath = screenshotPath.replace(/^ui\//, "ui/");
    }

    return { description, screenshotPath, atsLinks };
  } catch (error) {
    return { error: `ui inspection failed: ${error.message}` };
  } finally {
    await browser.close();
  }
}
