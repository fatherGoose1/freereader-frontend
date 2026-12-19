import { expect, test } from "@playwright/test";

test("landing page shows the hub hero, sources, social proof, demo, and final calls to action", async ({ page }) => {
  await page.goto("/");

  const feedback = page.getByRole("region", { name: "What Our Readers Say" });
  await expect(feedback.locator(".feedback-card")).toHaveCount(14);
  // Keep the viewport still while measuring the hero below.
  await feedback.locator(".feedback-card").first().evaluate((card) => card.focus({ preventScroll: true }));
  await expect.poll(() => feedback.locator(".feedback-track").evaluate((element) => getComputedStyle(element).animationPlayState)).toBe("paused");

  const hero = page.locator("main > section").first();
  const visual = hero.getByRole("img", {
    name: "Light particles flowing from Google Drive, OneDrive, SharePoint, Dropbox, RSS feeds, articles, EPUBs, PDFs, textbooks, and reports into an animated audio waveform.",
  });
  await expect(visual).toBeVisible();
  await expect(visual.locator("canvas")).toHaveCount(1);
  await expect(hero.locator("video")).toHaveCount(0);
  const primary = hero.getByRole("link", { name: "Open FreeReader" });
  const secondary = hero.getByRole("link", { name: "Hear a sample" });
  const primaryBounds = await primary.boundingBox();
  const secondaryBounds = await secondary.boundingBox();
  expect(primaryBounds).not.toBeNull();
  expect(secondaryBounds).not.toBeNull();
  if (Math.abs(primaryBounds!.y - secondaryBounds!.y) < 2) {
    expect(primaryBounds!.x + primaryBounds!.width).toBeLessThan(secondaryBounds!.x);
  } else {
    expect(primaryBounds!.y + primaryBounds!.height).toBeLessThanOrEqual(secondaryBounds!.y + 1);
  }

  const sources = page.getByRole("region", { name: /Listen to every one of your documents/ });
  const sourcesHeading = page.getByRole("heading", {
    level: 2,
    name: "Listen to every one of your documents across the internet.",
  });
  await expect(sourcesHeading).toBeVisible();
  await expect(sources.getByText("Google Drive", { exact: true }).first()).toBeVisible();
  for (const source of ["OneDrive", "SharePoint", "Dropbox", "RSS feeds", "Articles", "EPUBs", "PDFs", "Textbooks", "Reports"]) {
    await expect(sources.getByText(source, { exact: true }).first()).toBeVisible();
  }

  const demo = page.getByRole("region", { name: "Try it with any language" });
  await expect(demo.getByLabel("Sample text to narrate")).toBeVisible();
  await expect(demo.locator("video")).toHaveCount(0);
  const demoBounds = await demo.locator(".hero-demo").boundingBox();
  const sectionBounds = await demo.boundingBox();
  expect(demoBounds!.x + demoBounds!.width / 2).toBeCloseTo(sectionBounds!.x + sectionBounds!.width / 2, 0);

  await expect(page.getByText("Bring reading you have the rights to narrate")).toHaveCount(0);
  await expect(page.getByText("A wider world of voices")).toHaveCount(0);
  await expect(page.getByText("The live preview detects the language of your text automatically.")).toHaveCount(0);
  const final = page.locator(".final-actions");
  const viewport = page.viewportSize()!;
  for (const name of ["Start listening", "Download FreeReader on the App Store"]) {
    const button = await final.getByRole("link", { name }).boundingBox();
    expect(button).not.toBeNull();
    expect(button!.x).toBeGreaterThanOrEqual(0);
    expect(button!.x + button!.width).toBeLessThanOrEqual(viewport.width);
  }
});
