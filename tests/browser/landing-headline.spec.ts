import { expect, test } from "@playwright/test";

const VISUAL_LABEL =
  "Light particles flowing from Google Drive, OneDrive, SharePoint, Dropbox, RSS feeds, articles, EPUBs, PDFs, textbooks, and reports into an animated audio waveform.";

test("landing hero presents the reading hub, flowing light field, and primary actions", async ({ page }) => {
  await page.goto("/");
  const hero = page.locator("main > section").first();
  const heading = hero.getByRole("heading", { level: 1, name: "Anything on the internet read aloud." });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveText("Anything on the internet read aloud.");
  const line = heading.getByText("read aloud.", { exact: true });
  await expect(line).toHaveCSS("background-image", "none");
  await expect(line).toHaveCSS("font-style", "normal");
  await expect(line).toHaveCSS("font-family", await heading.evaluate((node) => getComputedStyle(node).fontFamily));
  await expect(
    hero.getByRole("heading", {
      level: 2,
      name: "Stream your files, articles, PDFs, RSS feeds, and listen to them as audiobooks.",
    }),
  ).toBeVisible();

  const primary = hero.getByRole("link", { name: "Open FreeReader" });
  const iosApp = hero.getByRole("link", { name: "Download FreeReader on the App Store" });
  const secondary = hero.getByRole("link", { name: "Hear a sample" });
  await expect(primary).toHaveAttribute("href", "/reader/audiobooks");
  await expect(iosApp).toHaveAttribute("href", "https://apps.apple.com/app/voicereader-text-to-speech/id6808351587");
  await expect(secondary).toHaveAttribute("href", "#demo");

  const visual = hero.getByRole("img", { name: VISUAL_LABEL });
  await expect(visual).toBeVisible();
  const canvas = visual.locator("canvas");
  await expect(canvas).toHaveCount(1);
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeGreaterThan(100);
  await page.waitForTimeout(200);
  const firstFrame = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  await page.waitForTimeout(250);
  const secondFrame = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  expect(secondFrame).not.toBe(firstFrame);
  await expect(hero.getByRole("button", { name: "Play the sample" })).toHaveCount(0);
  const stats = hero.getByRole("list", { name: "FreeReader in numbers" });
  await expect(stats).toBeVisible();
  await expect(stats.getByRole("listitem")).toHaveCount(2);
  await expect(stats).toContainText("50,000+ users");
  await expect(stats).toContainText("10 million hours of audio generated");

  async function expectNoOverflow() {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    const viewport = page.viewportSize()!;
    for (const link of [primary, iosApp, secondary]) {
      const box = await link.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
    }
    const sourcesFit = await visual.evaluate((stage) => {
      const boxes = Array.from(stage.querySelectorAll("span"), (node) => node.getBoundingClientRect());
      return boxes.every((box, index) => box.left >= 0 && box.right <= innerWidth &&
        boxes.slice(index + 1).every((other) => box.right <= other.left || box.left >= other.right ||
          box.bottom <= other.top || box.top >= other.bottom));
    });
    expect(sourcesFit).toBe(true);
  }

  await expectNoOverflow();
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoOverflow();
  const [mobilePrimary, mobileSecondary] = await Promise.all([primary.boundingBox(), secondary.boundingBox()]);
  const separated = Math.abs(mobilePrimary!.y - mobileSecondary!.y) < 2
    ? mobilePrimary!.x + mobilePrimary!.width <= mobileSecondary!.x + 1
    : mobilePrimary!.y + mobilePrimary!.height <= mobileSecondary!.y + 1;
  expect(separated).toBe(true);
  await page.setViewportSize({ width: 320, height: 740 });
  await expectNoOverflow();
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeGreaterThan(50);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 830, height: 640 });
  await expectNoOverflow();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expectNoOverflow();
  const headerHeight = await page.locator(".site-header").evaluate((header) => header.getBoundingClientRect().height);
  const heroHeight = await hero.evaluate((section) => section.getBoundingClientRect().height);
  expect(headerHeight + heroHeight).toBeCloseTo(page.viewportSize()!.height, 0);
});

test("reduced motion renders a calm static waveform", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const hero = page.locator("main > section").first();
  await expect(hero.getByRole("heading", { level: 1 })).toBeVisible();
  const canvas = hero.locator("canvas");
  await expect(canvas).toBeVisible();
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeGreaterThan(100);
  await page.waitForTimeout(250);
  const firstFrame = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  await page.waitForTimeout(300);
  const secondFrame = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL());
  expect(secondFrame).toBe(firstFrame);
});

test("the hero, library and reading view share a saved appearance", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const hero = page.locator("main > section").first();
  const palette = () => hero.evaluate((element) => getComputedStyle(element).color);
  const night = await palette();
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect.poll(palette).not.toBe(night);
  await hero.getByRole("link", { name: "Open FreeReader" }).click();
  const library = page.getByRole("main");
  await expect(library).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("button", { name: "Light", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(library).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Add something to listen to" }).click();
  const add = page.getByRole("dialog", { name: "Add reading" });
  const chooser = page.waitForEvent("filechooser");
  await add.getByRole("button", { name: /^Upload File/ }).click();
  await (await chooser).setFiles({ name: "Light.txt", mimeType: "text/plain", buffer: Buffer.from("It was a fine morning to read a new book.") });
  const paper = page.locator('[class*="eReaderViewport"]');
  await expect(paper).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(paper).toHaveCSS("background-color", "rgb(9, 14, 32)");
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.getByRole("button", { name: "Dark", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("link", { name: "FreeReader home" }).click();
  await expect.poll(palette).toBe(night);
});
