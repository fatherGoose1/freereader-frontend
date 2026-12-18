import { test, expect } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

test("follow a writer, open without generating speech, resume and organize", async ({ page }) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  test.skip(!url, "Requires a configured Supabase browser client");
  const user = { id: "88888888-8888-4888-8888-888888888888", email: "reader@example.org", aud: "authenticated",
    role: "authenticated", app_metadata: { provider: "google", providers: ["google"] }, user_metadata: {} };
  const session = { user, access_token: "feed-test", refresh_token: "refresh", token_type: "bearer",
    expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 };
  await page.addInitScript(({ key, session }) => {
    localStorage.setItem(key, JSON.stringify(session));
    localStorage.setItem(`freereader-first-login-gold:${session.user.id}`, "shown");
  }, { key: `sb-${new URL(url!).hostname.split(".")[0]}-auth-token`, session });
  await page.route("**/auth/v1/user", (route) => route.fulfill({ json: user }));
  await page.route("**/api/reader-usage**", (route) => route.fulfill({ json: { plan: "free" } }));
  await page.route("**/api/v1/freereader/usage/**", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/reader-lms/**", (route) => route.fulfill({ json: { connections: [], available: {} } }));
  await page.route("**/api/telemetry", (route) => route.fulfill({ status: 202, json: {} }));
  let following = false, unread = true, folder = "", speech = 0;
  await page.route("**/api/*tts*", (route) => { speech++; return route.abort(); });
  await page.route("**/api/reader-feeds/**", async (route) => {
    const req = route.request();
    const path = req.url().split("reader-feeds/")[1];
    if (path === "inbox") return route.fulfill({ json: {
      sources: following ? [{ id: "1", title: "One Useful Thing", url: "https://www.oneusefulthing.org/feed", unread: +unread, folder }] : [],
      items: following && (unread || !req.postDataJSON().unread) ? [{ id: "2", source: "1", date: "2026-12-18",
        title: "A small experiment", url: "https://example.org/a", kind: "article", excerpt: "A test.", unread }] : [],
      subjects: {}, more: false,
    } });
    if (path === "follow") {
      expect(req.postDataJSON().url).toBe("https://www.oneusefulthing.org/feed");
      following = true;
      return route.fulfill({ json: { added: true } });
    }
    if (path === "read") unread = !req.postDataJSON().read;
    if (path === "sources/1") folder = req.postDataJSON().folder;
    return route.fulfill({ json: { text: "This is the complete text of the small experiment." } });
  });
  await page.goto("/reader/audiobooks");
  await expect(page.getByRole("button", { name: "Account settings" })).toBeVisible();
  await page.getByRole("button", { name: /^Subscriptions/ }).click();
  await page.getByLabel("Find a source").fill("Ethan Mollick");
  await page.getByRole("article").filter({ hasText: "One Useful Thing" }).getByText("Follow", { exact: true }).click();
  await page.getByRole("button", { name: "Open in reader" }).click();
  await expect(page.getByText(/complete text of the small experiment/).first()).toBeVisible();
  await expect.poll(() => unread).toBe(false);
  expect(speech).toBe(0);
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  await page.getByRole("button", { name: "Mark unread" }).click();
  await expect(page.getByRole("button", { name: "Mark read" })).toBeVisible();
  await page.getByRole("button", { name: "Manage", exact: true }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByPlaceholder("Choose or create a folder").fill("Essays");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Essays · 1 unread/)).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Discover", exact: true }).click();
  await page.getByRole("button", { name: "arXiv", exact: true }).click();
  await page.getByLabel("Find a source").fill("cs.CV");
  await expect(page.getByText("arXiv · subject “cs.CV”")).toBeVisible();
  await expect(page.getByText(/PubMed · subject/)).toHaveCount(0);
  await page.getByRole("button", { name: "Latest", exact: false }).click();
  await page.getByRole("button", { name: "Open in reader" }).click();
  await expect(page.getByText(/complete text of the small experiment/).first()).toBeVisible();
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await expect(page.getByText("A small experiment", { exact: true })).toHaveCount(1);
});
