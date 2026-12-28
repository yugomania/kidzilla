// Run against a DEVELOPMENT server only. No production records, authentication,
// service role or live Supabase are used. npm install --no-save playwright
// in a dev checkout (or use an existing Playwright installation).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const base = process.env.BROWSER_BASE_URL || "http://127.0.0.1:3001";
const output = process.env.BROWSER_RESULTS_DIR || "browser-results";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE }
    : {}),
});
const waitForTitle = (page, name) => page.getByRole("heading", { name, exact: true }).waitFor();

try {
  for (const width of [360, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const errors = [], liveRequests = [];
    page.on("pageerror", err => errors.push(err.message));
    page.on("request", req => {
      if (/\/api\/(child|family)\//.test(new URL(req.url()).pathname)) liveRequests.push(req.url());
    });
    // Development previews must never touch a real child/family API, even if
    // an authenticated browser happens to open the preview.
    await page.route("**/api/child/**", route => route.abort());
    await page.route("**/api/family/**", route => route.abort());
    const response = await page.goto(base + "/preview/rewards", { waitUntil: "domcontentloaded" });
    assert.equal(response.status(), 200);
    await waitForTitle(page, "Zainab's Sticker Book");
    assert.equal(await page.locator("li[data-earned=true]").count(), 2);
    assert.equal(await page.locator("li[data-earned=false]").count(), 2);
    const progress = page.getByRole("progressbar", { name: "2 of 4 collected" });
    assert.equal(await progress.getAttribute("value"), "2");
    assert.equal(await page.getByRole("navigation", { name: "Child learning navigation" }).getByRole("link", { name: /My Achievements/ }).getAttribute("aria-current"), "page");

    await page.evaluate(async () => {
      await document.fonts.ready;
      for (const img of document.images) {
        img.loading = "eager";
        await img.decode().catch(() => {});
      }
    });
    const layout = await page.evaluate(() => {
      const visible = el => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden";
      const main = document.querySelector("main");
      const fontTooSmall = [...main.querySelectorAll("*")].filter(el =>
        visible(el) && !el.classList.contains("sr-only") &&
        [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim()) &&
        parseFloat(getComputedStyle(el).fontSize) < 16
      ).map(el => el.textContent.trim().slice(0, 70));
      const targetTooSmall = [...main.querySelectorAll("button, a")].filter(el => visible(el) &&
        (el.getBoundingClientRect().height < 48 || el.getBoundingClientRect().width < 48))
        .map(el => el.textContent.trim());
      return {
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        offscreen: [...main.querySelectorAll("button, a, li")].filter(el => {
          if (!visible(el)) return false;
          const r = el.getBoundingClientRect();
          return r.left < -1 || r.right > innerWidth + 1;
        }).map(el => el.textContent.trim().slice(0, 60)),
        brokenImages: [...document.images].filter(i => !i.complete || !i.naturalWidth).map(i => i.src),
        fontTooSmall, targetTooSmall
      };
    });
    assert.deepEqual(layout, { overflow: false, offscreen: [], brokenImages: [], fontTooSmall: [], targetTooSmall: [] }, `layout at ${width}`);
    await page.screenshot({ path: `${output}/11g-rewards-${width}.png`, fullPage: true });

    await page.getByRole("button", { name: "Tobi", exact: true }).click();
    await waitForTitle(page, "Tobi's Sticker Book");
    assert.equal(await page.locator("li[data-earned=true]").count(), 3);

    await page.getByRole("button", { name: "First Visit", exact: true }).click();
    assert.equal(await page.locator("li[data-earned=true]").count(), 0);
    await page.getByText("Ready Today!", { exact: true }).waitFor();
    assert.equal(await page.getByRole("progressbar", { name: "0 of 4 collected" }).getAttribute("value"), "0");
    if (width === 360) await page.screenshot({ path: `${output}/11g-rewards-empty-360.png`, fullPage: true });

    await page.getByRole("button", { name: "All Earned", exact: true }).click();
    assert.equal(await page.locator("li[data-earned=true]").count(), 4);
    assert.equal(await page.locator("li[data-earned=false]").count(), 0);

    await page.getByRole("button", { name: "Loading", exact: true }).click();
    await waitForTitle(page, "Opening your Sticker Book...");
    assert.equal(await page.locator("li[data-earned]").count(), 0);

    await page.getByRole("button", { name: "Network Error", exact: true }).click();
    await waitForTitle(page, "We could not open your Sticker Book");
    assert.equal(await page.locator("li[data-earned]").count(), 0);
    if (width === 360) await page.screenshot({ path: `${output}/11g-rewards-error-360.png`, fullPage: true });
    await page.getByRole("button", { name: "Try Again", exact: true }).click();
    await waitForTitle(page, "Tobi's Sticker Book");

    await page.getByRole("button", { name: "Parents", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await dialog.getByRole("button", { name: "Stay in Child Mode" }).click();
    assert.equal(await dialog.count(), 0);
    await page.getByRole("button", { name: "Parents", exact: true }).click();
    await dialog.waitFor();
    await dialog.getByRole("spinbutton").fill("0");
    await dialog.getByRole("button", { name: "Unlock", exact: true }).click();
    await dialog.getByText("That answer did not match. Try the new question above.").waitFor();
    const question = await dialog.getByText(/^What is \d+ [+/×−] \d+\?$/).textContent();
    const [, left, op, right] = question.match(/What is (\d+) ([+×−]) (\d+)\?/);
    const a = Number(left), b = Number(right), result = op === "+" ? a + b : op === "×" ? a * b : a - b;
    await dialog.getByRole("spinbutton").fill(String(result));
    await dialog.getByRole("button", { name: "Unlock", exact: true }).click();
    await page.getByText("Parent Gate passed in preview; no live session changed.").waitFor();
    assert.deepEqual(liveRequests, [], "Preview called a live child or family API");
    assert.deepEqual(errors, [], "Runtime errors");
    console.log(`PASS rewards preview ${width}px: populated, child switch, empty, all earned, loading, recovery, gate, accessibility, isolated network`);
    await page.close();
  }
} finally {
  await browser.close();
}
