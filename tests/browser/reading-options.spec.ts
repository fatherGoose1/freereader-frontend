import { test, expect, type Page } from "@playwright/test";
import { loadEnvConfig } from "@next/env";
import JSZip from "jszip";
import { spokenWords } from "../../app/reader/spokenWord";

loadEnvConfig(process.cwd());
const text = "Latin meets Latinist (a quiet aside) and [an editorial note]. Latin visits New York.";

function wav(): Buffer {
  const data = Buffer.alloc(44 + 24_000 * 30 * 2);
  data.write("RIFF", 0); data.writeUInt32LE(data.length - 8, 4); data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22);
  data.writeUInt32LE(24_000, 24); data.writeUInt32LE(48_000, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
  data.write("data", 36); data.writeUInt32LE(data.length - 44, 40);
  return data;
}
async function controls(page: Page) {
  const tools = page.getByRole("button", { name: "Expand reading tools" });
  if (await tools.isVisible()) await tools.click();
  const player = page.getByRole("button", { name: "Expand player controls" });
  if (await player.isVisible()) await player.click();
}
async function importText(page: Page) {
  await expect(page.getByText("Loading your library…")).toHaveCount(0);
  await page.locator('input[type="file"]').first().setInputFiles({ name: "Reading Settings Example.txt", mimeType: "text/plain", buffer: Buffer.from(text) });
  await expect(page.locator("article")).toBeVisible();
  await controls(page);
}
async function openOptions(page: Page) {
  await page.getByRole("button", { name: "Reading Settings", exact: true }).click();
  return page.getByRole("dialog", { name: "Reading Settings", exact: true });
}

async function signedIn(page: Page, prefs: Record<string, unknown>) {
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  test.skip(!supabase, "Supabase frontend URL is needed for browser auth simulation");
  const user = { id: "22222222-2222-4222-8222-222222222222", email: "reading-options@example.com", aud: "authenticated", role: "authenticated", created_at: new Date().toISOString(),
    app_metadata: { provider: "google", providers: ["google"] }, user_metadata: { freereader_reader_preferences: prefs } };
  await page.route("**/auth/v1/user", async (route) => {
    if (route.request().method() === "PUT") Object.assign(user.user_metadata, route.request().postDataJSON().data);
    await route.fulfill({ status: 200, json: user });
  });
  await page.route("**/api/reader-usage**", (route) => route.fulfill({ status: 200, json: { plan: "free" } }));
  const key = `sb-${new URL(supabase!).hostname.split(".")[0]}-auth-token`;
  await page.addInitScript(({ key, user }) => {
    localStorage.setItem(`freereader-first-login-gold:${user.id}`, "shown");
    localStorage.setItem(key, JSON.stringify({ access_token: "reading-options-test-token", refresh_token: "test-refresh", token_type: "bearer", expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600, user }));
  }, { key, user });
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/telemetry", (route) => route.fulfill({ status: 202, json: {} }));
  await page.route("**/api/v1/freereader/**", (route) => route.fulfill({ status: 200, json: {} }));
});

test("Reading Settings match the other settings popovers and dismiss with Escape or an outside click", async ({ page }) => {
  await page.goto("/reader/audiobooks");
  await importText(page);
  const appearance = (element: HTMLElement) => {
    const style = getComputedStyle(element), bounds = element.getBoundingClientRect();
    const title = getComputedStyle(element.querySelector("strong")!);
    const done = getComputedStyle(element.querySelector("button")!);
    return { top: bounds.top, right: innerWidth - bounds.right, width: bounds.width,
      padding: style.padding, borderRadius: style.borderRadius, boxShadow: style.boxShadow,
      titleSize: title.fontSize, titleWeight: title.fontWeight, doneSize: done.fontSize,
      doneColor: done.color, doneBackground: done.backgroundColor, doneBorder: done.borderWidth };
  };
  await page.getByRole("button", { name: "Font", exact: true }).click();
  const font = page.getByRole("dialog", { name: "Font settings", exact: true });
  const fontAppearance = await font.evaluate(appearance);
  const fontSwitch = await font.getByRole("switch").first().evaluate((element) => {
    const style = getComputedStyle(element); return { width: style.width, height: style.height, radius: style.borderRadius };
  });
  await font.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Voice", exact: true }).click();
  const voice = page.getByRole("dialog", { name: "Audio settings", exact: true });
  const voiceAppearance = await voice.evaluate(appearance);
  await voice.getByRole("button", { name: /Reading Settings & pronunciations/ }).click();
  let reading = page.getByRole("dialog", { name: "Reading Settings", exact: true });
  const readingAppearance = await reading.evaluate(appearance);
  expect(readingAppearance).toEqual(fontAppearance);
  expect({ ...readingAppearance, width: voiceAppearance.width }).toEqual(voiceAppearance);
  expect(await reading.getByRole("switch").first().evaluate((element) => {
    const style = getComputedStyle(element); return { width: style.width, height: style.height, radius: style.borderRadius };
  })).toEqual(fontSwitch);
  await page.keyboard.press("Escape");
  await expect(reading).not.toBeVisible();
  reading = await openOptions(page);
  await page.mouse.click(3, 3);
  await expect(reading).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Reading Settings", exact: true })).toBeFocused();
});

test("Reading Settings save per document, preview omissions, and restore selected text", async ({ page }) => {
  await page.goto("/reader/audiobooks");
  await importText(page);
  let dialog = await openOptions(page);
  await dialog.getByRole("switch", { name: /Skip everything in parentheses/ }).check();
  await dialog.getByRole("switch", { name: /Skip everything in square brackets/ }).check();
  await dialog.getByText(/Preview cleanup/).click();
  await expect(dialog.getByText("Latin meets Latinist and. Latin visits New York.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator("article")).toContainText(text);
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await page.getByRole("button", { name: /^txt Reading Settings Example/ }).click();
  await controls(page);
  dialog = await openOptions(page);
  await expect(dialog.getByRole("switch", { name: /Skip everything in parentheses/ })).toBeChecked();
  await dialog.getByText("Skip selected text or the current passage", { exact: true }).click();
  const passage = dialog.getByRole("textbox", { name: "Current passage" });
  await passage.evaluate((node) => { (node as HTMLTextAreaElement).focus(); (node as HTMLTextAreaElement).setSelectionRange(0, 5); });
  await dialog.getByRole("button", { name: "Skip selected text", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Restore skipped text 1" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  dialog = await openOptions(page);
  await dialog.getByRole("button", { name: "Restore skipped text 1" }).click();
  await dialog.getByRole("button", { name: "Reset cleanup" }).click();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  dialog = await openOptions(page);
  await expect(dialog.getByRole("switch", { name: /Skip everything in parentheses/ })).not.toBeChecked();
  await expect(dialog.getByRole("button", { name: /Restore skipped text/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reading Settings", exact: true })).toBeFocused();
});

test("pronunciations preview in the active voice, apply to playback, and invalidate prior audio after edits", async ({ page }) => {
  const prefs = { version: 1, updatedAt: new Date().toISOString(), defaultVoices: { en: "lite_wren" }, speakingSpeed: 1.3 };
  await signedIn(page, prefs);
  const requests: { texts: string[]; voice: string; speed: number; engine: string }[] = [];
  await page.route("**/api/tts", async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: "audio/wav", body: wav() });
  });
  await page.goto("/reader/audiobooks");
  await expect(page.getByRole("button", { name: "Account settings" })).toBeVisible();
  await importText(page);
  let dialog = await openOptions(page);
  const pronunciations = dialog.locator('section[aria-label="Pronunciations"]');
  await expect(dialog.locator("section[aria-label]").first()).toHaveAttribute("aria-label", "Pronunciations");
  await expect(pronunciations.locator("summary")).toContainText("0 custom pronunciations");
  await expect(pronunciations.getByRole("button", { name: "＋ Add", exact: true })).not.toBeVisible();
  await pronunciations.locator("summary").click();
  await dialog.getByRole("button", { name: "＋ Add", exact: true }).click();
  await dialog.getByRole("textbox", { name: "Word or phrase", exact: true }).fill("Latin");
  await dialog.getByRole("textbox", { name: "Say it like this" }).fill("la-teen");
  await dialog.getByRole("button", { name: "▶ Play", exact: true }).click();
  await expect.poll(() => requests.length).toBe(1);
  await expect(dialog.getByText(/Preparing or playing pronunciation/)).toHaveCount(0);
  expect(requests[0]).toMatchObject({ texts: ["la-teen."], voice: "lite_wren", speed: 1.3, engine: "paradee_lite" });
  await dialog.getByRole("button", { name: "Save pronunciation", exact: true }).click();
  await expect(pronunciations.locator("summary")).toContainText("1 custom pronunciation");
  await expect(pronunciations.locator("li")).toHaveCount(1);
  expect((await pronunciations.locator("li").boundingBox())!.height).toBeLessThan(64);
  await pronunciations.locator("summary").click();
  await expect(pronunciations.getByRole("button", { name: "Edit", exact: true })).not.toBeVisible();
  await dialog.getByRole("switch", { name: /Skip everything in parentheses/ }).check();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Listen", exact: true }).last().click();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1].texts[0]).toContain("la-teen meets Latinist");
  expect(requests[1].texts[0]).not.toContain("quiet aside");
  expect(requests[1].texts[0]).toContain("la-teen visits New York");
  await expect(page.locator("article")).toContainText(text);
  dialog = await openOptions(page);
  await expect(pronunciations.locator("summary")).toContainText("1 custom pronunciation");
  await pronunciations.locator("summary").click();
  await dialog.getByRole("button", { name: "Edit", exact: true }).click();
  await dialog.getByRole("textbox", { name: "Say it like this" }).fill("LAT-in");
  await dialog.getByRole("button", { name: "Save pronunciation", exact: true }).click();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Listen", exact: true }).last().click();
  await expect.poll(() => requests.length).toBe(3);
  expect(requests[2].texts[0]).toContain("Lat-in meets Latinist");
  dialog = await openOptions(page);
  await pronunciations.locator("summary").click();
  await dialog.getByRole("button", { name: "Delete pronunciation for Latin" }).click();
  await expect(pronunciations.locator("summary")).toContainText("0 custom pronunciations");
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Listen", exact: true }).last().click();
  await expect.poll(() => requests.length).toBe(4);
  expect(requests[3].texts[0]).toContain("Latin meets Latinist");
});

test("PDF word highlights follow the original spelling after cleanup and phonetic expansion", async ({ page }) => {
  await signedIn(page, { version: 1, updatedAt: new Date().toISOString(), defaultVoices: { en: "af_heart" }, speakingSpeed: 1,
    pronunciations: [{ id: "latin", word: "Latin", replacement: "la teen", language: "en" }] });
  await page.route("**/api/tts", async (route) => {
    const { texts } = route.request().postDataJSON();
    expect(texts[0]).toBe("la teen meets Latinist.");
    const zip = new JSZip();
    zip.file("0.m4a", wav());
    zip.file("0.json", JSON.stringify(spokenWords(texts[0]).map((_, n) => [n, n, n === 3 ? 30 : n + 1])));
    await route.fulfill({ status: 200, contentType: "application/zip", body: await zip.generateAsync({ type: "nodebuffer" }) });
  });
  const visible = "  Latin (an aside) meets Latinist.  ";
  const stream = `BT /F1 16 Tf 50 600 Td (${visible.replace(/[()]/g, "\\$&")}) Tj ET`;
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, n) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${n + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  await page.goto("/reader/audiobooks");
  await expect(page.getByText("Loading your library…")).toHaveCount(0);
  await page.locator('input[type="file"]').first().setInputFiles({ name: "Pronunciation Highlights.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf) });
  await expect(page.locator('article [class*="textLayer"]')).toContainText("Latin (an aside) meets Latinist.");
  await controls(page);
  const dialog = await openOptions(page);
  await dialog.getByRole("switch", { name: /Skip everything in parentheses/ }).check();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Listen", exact: true }).last().click();
  const overlay = page.locator('article [class*="wordHighlights"] span').first();
  await expect(overlay).toBeVisible();
  const initial = await overlay.evaluate((node) => node.getBoundingClientRect().x);
  await page.locator("audio").evaluate((audio: HTMLAudioElement) => { audio.currentTime = 1.2; });
  await expect(overlay).toBeVisible();
  expect(await overlay.evaluate((node) => node.getBoundingClientRect().x)).toBeCloseTo(initial, 0);
  await page.locator("audio").evaluate((audio: HTMLAudioElement) => { audio.currentTime = 2.2; });
  await expect.poll(() => overlay.evaluate((node) => node.getBoundingClientRect().x)).toBeGreaterThan(initial + 10);
  await page.getByRole("button", { name: "E-reader", exact: true }).click();
  await expect.poll(() => page.evaluate(() => Array.from(CSS.highlights.get("freereader-spoken-word") ?? [], (range) => range.toString())[0])).toBe("meets");
  await expect(page.locator("article")).toContainText("Latin (an aside) meets Latinist.");
});
