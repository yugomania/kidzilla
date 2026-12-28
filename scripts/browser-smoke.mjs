import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const base = process.env.BROWSER_BASE_URL || "http://127.0.0.1:3000";
const channel = process.env.PLAYWRIGHT_CHANNEL || undefined;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;

await mkdir("browser-results", { recursive: true });

// Verify production preview routes remain blocked (HTTP 404)
for (const [previewPath, headers] of [
  ["/preview", {}],
  ["/preview/child-home", {}],
  ["/preview/subject", {}],
  ["/preview/parent-dashboard", {}],
  ["/preview/rewards", {}],
  ["/preview/curriculum", {}],
  ["/preview/curriculum", { RSC: "1" }],
  ["/preview/rewards", { RSC: "1" }],
  ["/preview", { RSC: "1" }],
]) {
  const res = await fetch(base + previewPath, { headers, redirect: "manual" });
  assert.equal(
    res.status,
    404,
    `Expected ${previewPath} (${JSON.stringify(headers)}) to return 404 in production, got ${res.status}`
  );
  console.log("PASS preview-404", previewPath, JSON.stringify(headers));
}

// Verify unauthenticated visitors cannot reach protected child/admin routes.
for (const [route, expected] of [
  ["/admin/curriculum", 307], ["/api/admin/curriculum", 401],
  ["/child/stickers", 307], ["/api/child/rewards", 401],
  ["/onboarding/consent", 307], ["/api/family/consent", 401],
]) {
  const res = await fetch(base + route, { redirect: "manual" });
  assert.equal(res.status, expected, `Expected unauthenticated ${route} to return ${expected}`);
  console.log("PASS unauthenticated", route, expected);
}

const ROUTES = [
  ["/", "Where curious young minds grow every day."],
  ["/auth/login", "Parent Log In"],
  ["/auth/signup", "Create Parent Account"],
  ["/auth/forgot-password", "Reset your password"],
  ["/auth/reset-password", "Choose a new password"],
];

const browser = await chromium.launch({
  headless: true,
  ...(channel ? { channel } : {}),
  ...(executablePath ? { executablePath } : {}),
});

try {
  for (const width of [360, 768, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message}`));

    for (const [route, heading] of ROUTES) {
      const response = await page.goto(base + route, { waitUntil: "networkidle" });
      assert.ok(response?.ok(), `${route} returned ${response?.status()}`);
      await page.getByRole("heading", { name: heading, exact: true }).waitFor();

      await page.evaluate(async () => {
        await document.fonts.ready;
        for (const img of document.images) {
          // Scroll lazy images into view without mutating React-owned markup.
          img.scrollIntoView({ behavior: "instant", block: "center" });
          if (!img.complete) {
            await new Promise((resolve) => {
              img.addEventListener("load", resolve, { once: true });
              img.addEventListener("error", resolve, { once: true });
              setTimeout(resolve, 5000);
            });
          }
          await Promise.race([
            img.decode().catch(() => {}),
            new Promise((resolve) => setTimeout(resolve, 3000)),
          ]);
        }
        window.scrollTo({ top: 0, behavior: "instant" });
      });

      const state = await page.evaluate(() => {
        const decodeSrc = (raw) => {
          if (!raw) return "";
          try {
            return decodeURIComponent(raw);
          } catch {
            return raw;
          }
        };
        return {
          width: document.documentElement.scrollWidth,
          viewport: document.documentElement.clientWidth,
          broken: [...document.images]
            .filter((i) => !i.complete || i.naturalWidth === 0)
            .map((i) => i.getAttribute("src")),
          art: [...document.images].filter((i) =>
            decodeSrc(i.getAttribute("src")).includes("/assets/")
          ).length,
        };
      });

      const shotName = route === "/" ? "home" : route.split("/").at(-1);
      await page.screenshot({
        path: `browser-results/${width}-${shotName}.png`,
        fullPage: true,
      });

      assert.ok(
        state.width <= state.viewport + 1,
        `${route} horizontal overflow at ${width}: ${state.width} > ${state.viewport}`
      );
      assert.deepEqual(state.broken, [], `${route} broken images at ${width}`);
      assert.ok(state.art >= 1, `${route} missing /assets/ artwork at ${width}`);

      if (route === "/auth/login") {
        const loginPassword = page.locator("#login-password");
        assert.equal(await loginPassword.getAttribute("type"), "password");
        await page.getByRole("button", { name: "Show password", exact: true }).click();
        assert.equal(await loginPassword.getAttribute("type"), "text");
        await page.getByRole("button", { name: "Hide password", exact: true }).click();
        assert.equal(await loginPassword.getAttribute("type"), "password");
        assert.equal(
          await page.getByRole("button", { name: "Log In to Family Hub", exact: true }).isVisible(),
          true
        );
      }

      if (route === "/auth/signup") {
        const passwordInput = page.locator("#signup-password");
        const confirmInput = page.locator("#signup-confirm-password");
        const passwordToggle = page.locator('button[aria-controls="signup-password"]');
        const confirmToggle = page.locator('button[aria-controls="signup-confirm-password"]');

        assert.equal(await passwordInput.getAttribute("type"), "password");
        assert.equal(await confirmInput.getAttribute("type"), "password");

        // Independent toggle for Password field
        await passwordToggle.click();
        assert.equal(await passwordInput.getAttribute("type"), "text");
        assert.equal(await confirmInput.getAttribute("type"), "password");
        await passwordToggle.click();
        assert.equal(await passwordInput.getAttribute("type"), "password");

        // Independent toggle for Confirm Password field
        await confirmToggle.click();
        assert.equal(await confirmInput.getAttribute("type"), "text");
        assert.equal(await passwordInput.getAttribute("type"), "password");
        await confirmToggle.click();
        assert.equal(await confirmInput.getAttribute("type"), "password");

        // Create Account button visible
        const createBtn = page.getByRole("button", { name: "Create Account", exact: true });
        assert.equal(await createBtn.isVisible(), true);

        // Mismatched passwords produce the expected validation error
        await page.locator("#signup-email").fill("parent.smoke@example.com");
        await passwordInput.fill("correct horse battery staple");
        await confirmInput.fill("different horse battery staple");
        await createBtn.click();

        const mismatchError = page.locator("#signup-confirm-password-error");
        await mismatchError.waitFor({ state: "visible" });
        const errorText = (await mismatchError.innerText()).trim();
        assert.equal(
          errorText,
          "Passwords do not match. Please enter the same password in both fields."
        );
      }

      if (route === "/auth/forgot-password") {
        assert.equal(await page.locator("#recovery-email").isVisible(), true);
        assert.equal(
          await page.getByRole("button", { name: "Send reset link", exact: true }).isVisible(),
          true
        );
      }

      if (route === "/auth/reset-password") {
        const newPassword = page.locator("#new-password");
        const confirmNew = page.locator("#confirm-password");
        assert.equal(await newPassword.isVisible(), true);
        assert.equal(await confirmNew.isVisible(), true);
        assert.equal(
          await page.getByRole("button", { name: "Save new password", exact: true }).isVisible(),
          true
        );
        await page.getByRole("button", { name: "Show passwords", exact: true }).click();
        assert.equal(await newPassword.getAttribute("type"), "text");
        assert.equal(await confirmNew.getAttribute("type"), "text");
        await page.getByRole("button", { name: "Hide passwords", exact: true }).click();
        assert.equal(await newPassword.getAttribute("type"), "password");
        assert.equal(await confirmNew.getAttribute("type"), "password");
      }

      console.log("PASS", width, route);
    }

    // Uniquely scoped landing & auth navigation checks at each viewport
    await page.goto(base + "/", { waitUntil: "networkidle" });
    await page
      .locator("section#about")
      .getByRole("link", { name: "Create parent account", exact: true })
      .click();
    await page.waitForURL("**/auth/signup");

    await page.goto(base + "/", { waitUntil: "networkidle" });
    await page
      .locator("header")
      .getByRole("link", { name: "Get started", exact: true })
      .click();
    await page.waitForURL("**/auth/signup");

    await page.goto(base + "/", { waitUntil: "networkidle" });
    await page
      .locator("section#about")
      .getByRole("link", { name: "Parent log in", exact: true })
      .click();
    await page.waitForURL("**/auth/login");

    await page.getByRole("link", { name: "Forgot password?", exact: true }).click();
    await page.waitForURL("**/auth/forgot-password");

    assert.deepEqual(errors, [], `Browser runtime errors at ${width}`);
    await context.close();
  }
} finally {
  await browser.close();
}
