import { test, expect } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

test("existing subscription links reopen the modal without automatically following", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/reader-feeds/**", (route) => { requests++; return route.abort(); });
  await page.addInitScript(() => {
    sessionStorage.setItem("freereader:pending-feed", JSON.stringify({ address: "https://example.org/rss", expires: Date.now() + 60000 }));
  });
  await page.goto("/reader/audiobooks?view=subscriptions");
  const dialog = page.getByRole("dialog", { name: "Subscriptions" });
  const input = dialog.getByLabel("RSS, Atom, or Substack URL");
  await expect(input).toHaveValue("https://example.org/rss");
  await expect(page).toHaveURL(/\/reader\/audiobooks$/);
  await dialog.getByRole("button", { name: "Sign in to follow" }).click();
  await expect(page.getByRole("dialog", { name: "Sign in to follow feeds" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(input).toHaveValue("https://example.org/rss");
  await page.mouse.click(3, 3);
  await expect(dialog).toHaveCount(0);
  await page.goto("/reader/audiobooks#subscriptions");
  await expect(input).toHaveValue("");
  expect(requests).toBe(0);
});

test("paste a feed in the library modal, read, search and organize", async ({ page }) => {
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
  const feedUrl = "https://raphaelsebban.substack.com/feed";
  await page.route("**/api/*tts*", (route) => { speech++; return route.abort(); });
  await page.route("**/api/reader-feeds/**", async (route) => {
    const req = route.request();
    const path = req.url().split("reader-feeds/")[1];
    if (path === "inbox") return route.fulfill({ json: {
      sources: following ? [{ id: "1", title: "Field Notes", url: feedUrl, unread: +unread, folder }] : [],
      items: following && (unread || !req.postDataJSON().unread) ? [{ id: "2", source: "1", date: "2026-12-18",
        title: "A small experiment", url: "https://example.org/a", kind: "article", excerpt: "A test.", unread }] : [],
      subjects: { "Computer vision": "cs.CV" }, more: false, digestAvailable: true, digest: false,
    } });
    if (path === "follow") {
      expect(req.postDataJSON()).toEqual({ url: feedUrl });
      following = true;
      return route.fulfill({ json: { added: true } });
    }
    if (path === "read") unread = !req.postDataJSON().read;
    if (path === "sources/1") folder = req.postDataJSON().folder;
    return route.fulfill({ json: { text: "This is the complete text of the small experiment." } });
  });
  await page.goto("/reader/audiobooks");
  await expect(page.getByRole("button", { name: "Account settings" })).toBeVisible();
  const trigger = page.getByRole("button", { name: /^Subscriptions/ });
  const dialog = page.getByRole("dialog", { name: "Subscriptions" });
  const input = dialog.getByLabel("RSS, Atom, or Substack URL");
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(page.locator("h1", { hasText: "Your library" })).toBeVisible();
  await expect(page).toHaveURL(/\/reader\/audiobooks$/);
  await expect(dialog.getByText("Substack", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Substack|PubMed|Discover/ })).toHaveCount(0);
  await expect(dialog.getByRole("article")).toHaveCount(0);
  await input.fill("Computer vision");
  await input.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("feed URL");
  expect(following).toBe(false);
  await input.fill("https://substack.com/@raphaelsebban");
  const preview = dialog.getByRole("status").filter({ hasText: "Substack RSS feed" });
  await expect(preview).toContainText(feedUrl);
  await expect(input).toHaveValue("https://substack.com/@raphaelsebban");
  expect(following).toBe(false);
  await input.fill("https://example.org/my-public-feed.xml?lang=en");
  await expect(preview).toHaveCount(0);
  await input.fill("https://substack.com/@raphaelsebban");
  await dialog.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(preview).toHaveCount(0);
  await page.getByRole("button", { name: "Open in reader" }).click();
  await expect(page.getByText(/complete text of the small experiment/).first()).toBeVisible();
  await expect.poll(() => unread).toBe(false);
  expect(speech).toBe(0);
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  await page.getByRole("button", { name: "Mark unread" }).click();
  await expect(page.getByRole("button", { name: "Mark read" })).toBeVisible();
  await dialog.getByRole("button", { name: /^Manage/ }).click();
  await expect(dialog.getByRole("button", { name: "Export OPML" })).toBeVisible();
  await expect(page.getByText(/daily digest|email forwarding/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByPlaceholder("Choose or create a folder").fill("Essays");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Essays · 1 unread/)).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  const search = dialog.getByLabel("Search your feeds");
  await search.fill("unrelated");
  await expect(dialog.getByText("No feeds match your search.")).toBeVisible();
  await search.fill("essays");
  await dialog.getByRole("button", { name: "Field Notes" }).click();
  await expect(dialog.getByLabel("Filter by source or folder")).toHaveValue("1");
  await page.getByRole("button", { name: "Open in reader" }).click();
  await expect(page.getByText(/complete text of the small experiment/).first()).toBeVisible();
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  await dialog.getByRole("button", { name: "Close subscriptions" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByText("A small experiment", { exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Add content", exact: true }).click();
  await page.getByRole("dialog", { name: "Add reading" }).getByRole("button", { name: /^Subscriptions/ }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your library" })).toBeVisible();
});
