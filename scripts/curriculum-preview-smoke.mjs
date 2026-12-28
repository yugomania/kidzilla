// Runs the shared administration checklist against synthetic development data.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const base = process.env.BROWSER_BASE_URL || "http://127.0.0.1:3001";
const output = process.env.BROWSER_RESULTS_DIR || "browser-results";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}),
});
try {
  for (const width of [360, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const errors = [], liveRequests = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/admin/")) liveRequests.push(request.url()); });
    await page.route("**/api/admin/**", route => route.abort());
    const response = await page.goto(base + "/preview/curriculum", { waitUntil: "domcontentloaded" });
    assert.equal(response.status(), 200);
    await page.getByRole("heading", { name: "Pilot Curriculum Readiness", exact: true }).waitFor();
    const cards = page.locator("li[data-checklist-complete]");
    assert.equal(await cards.count(), 4);
    assert.equal(await page.locator("li[data-checklist-complete=true]").count(), 1);

    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => {
      const main = document.querySelector("main");
      const visible = e => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden";
      return {
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        clipped: [...main.querySelectorAll("button,a,select,input,summary,li")].filter(e => {
          if (!visible(e)) return false;
          const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1;
        }).map(e => e.textContent.trim().slice(0,60)),
        fonts: [...main.querySelectorAll("*")].filter(e => visible(e) &&
          [...e.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim()) &&
          parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.textContent.trim().slice(0,60)),
        targets: [...main.querySelectorAll("button,a,select,input,summary")].filter(e => visible(e) &&
          (e.getBoundingClientRect().height < 48 || e.getBoundingClientRect().width < 48)).map(e => e.textContent.trim().slice(0,60)),
      };
    });
    assert.deepEqual(layout, { overflow: false, clipped: [], fonts: [], targets: [] }, `layout at ${width}`);
    await page.screenshot({ path: `${output}/11h-curriculum-${width}.png`, fullPage: true });

    await page.getByLabel("Grade", { exact: true }).selectOption("grade_1");
    assert.equal(await cards.count(), 2);
    await page.getByLabel("Checklist", { exact: true }).selectOption("ready");
    assert.equal(await cards.count(), 1);
    await page.getByRole("heading", { name: "Counting Objects to Ten" }).waitFor();
    await cards.locator("summary").click();
    await page.getByText("Count ten objects with one-to-one correspondence", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Clear Filters", exact: true }).click();
    await page.getByLabel("Subject", { exact: true }).selectOption("english");
    assert.equal(await cards.count(), 1);
    await page.getByText("Sample lesson — replace or review", { exact: true }).waitFor();
    await page.getByLabel("Search lessons").fill("not found");
    await page.getByRole("heading", { name: "No lessons match these filters" }).waitFor();
    await page.getByRole("button", { name: "Clear Filters", exact: true }).first().click();
    assert.equal(await cards.count(), 4);

    await page.getByRole("button", { name: "Empty Curriculum", exact: true }).click();
    await page.getByRole("heading", { name: "No curriculum lessons yet" }).waitFor();
    await page.getByRole("button", { name: "Loading", exact: true }).click();
    await page.getByRole("heading", { name: "Loading curriculum..." }).waitFor();
    await page.getByRole("button", { name: "Network Error", exact: true }).click();
    await page.getByRole("heading", { name: "Curriculum checklist unavailable" }).waitFor();
    assert.equal(await cards.count(), 0);
    await page.getByRole("button", { name: "Try Again", exact: true }).click();
    assert.equal(await cards.count(), 4);

    const firstCard = cards.first();
    await firstCard.getByRole("link", { name: /Review questions/ }).click();
    await page.waitForURL("**/preview/admin?tab=questions");
    await page.getByRole("button", { name: "Question Review", exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Question Review", exact: true }).getAttribute("aria-pressed"), "true");
    assert.deepEqual(liveRequests, []);
    assert.deepEqual(errors, []);
    console.log(`PASS curriculum preview ${width}px: layout, grade/subject/status/search, details, empty/error/loading/retry, queue link, no live requests`);
    await page.close();
  }
} finally { await browser.close(); }
