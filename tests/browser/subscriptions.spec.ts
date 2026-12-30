import { test, expect, type Page } from "@playwright/test";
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
  const input = dialog.getByLabel("RSS feed URL");
  await expect(input).toHaveValue("https://example.org/rss");
  await expect(page).toHaveURL(/\/reader\/audiobooks$/);
  await dialog.getByRole("button", { name: "Sign in to follow" }).click();
  await expect(page.getByRole("dialog", { name: "Sign in to follow feeds" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(input).toHaveValue("https://example.org/rss");
  await page.mouse.click(3, 3);
  await expect(dialog).toHaveCount(0);
  await page.goto("/reader/audiobooks#subscriptions");
  await dialog.getByRole("button", { name: "RSS", exact: true }).click();
  await expect(input).toHaveValue("");
  expect(requests).toBe(0);
});

async function mockReader(page: Page) {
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
}

test("choose a subscription platform, preview public feeds and follow a source", async ({ page }, testInfo) => {
  await mockReader(page);
  const follows: unknown[] = [];
  const lookups: unknown[] = [];
  await page.route("**/api/reader-feeds/**", (route) => {
    const req = route.request();
    const data = req.postDataJSON();
    if (req.url().endsWith("/inbox")) return route.fulfill({ json: { sources: [], items: [], more: false } });
    if (req.url().endsWith("/follow")) {
      follows.push(data);
      return route.fulfill({ json: { added: true } });
    }
    lookups.push(data);
    if (data.mode === "ghost") return route.fulfill({ json: { publications: ["https://notes.example/rss/"] } });
    return route.fulfill({ json: { feed: data.url, title: "New essays", posts: [
      { id: "p1", title: "Notes from the field", url: "https://example.org/notes", author: "Ada", kind: "link" },
    ] } });
  });
  await page.goto("/reader/audiobooks");
  await expect(page.getByRole("button", { name: "Account settings" })).toBeVisible();
  await page.getByRole("button", { name: /^Subscriptions/ }).click();
  const dialog = page.getByRole("dialog", { name: "Subscriptions" });
  for (const name of ["WordPress", "Ghost", "Medium", "Substack", "RSS", "Atom", "arXiv", "PubMed"]) {
    await expect(dialog.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("sources.png") });
  await dialog.getByRole("button", { name: "Medium", exact: true }).click();
  await dialog.getByRole("button", { name: "Science" }).click();
  await expect(dialog.getByText("Notes from the field")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Import" })).toHaveCount(0);
  expect(lookups).toContainEqual({ mode: "feed", url: "https://medium.com/feed/tag/science" });
  await dialog.getByRole("button", { name: "All sources" }).click();
  await dialog.getByRole("button", { name: "Ghost", exact: true }).click();
  await dialog.getByRole("button", { name: "notes.example" }).click();
  await expect(dialog.getByText("Notes from the field")).toBeVisible();
  expect(follows).toHaveLength(0);
  await dialog.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(dialog.getByText("Feed added.")).toBeVisible();
  await dialog.getByRole("button", { name: "Ghost", exact: true }).click();
  const ghost = dialog.getByLabel("Ghost handle or publication URL");
  await expect(ghost).toHaveAccessibleDescription(/On the social web/);
  await ghost.fill("@index@jackherrington.com");
  await expect(dialog.getByRole("status")).toContainText("https://jackherrington.com/rss/");
  await dialog.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(dialog.getByText("Notes from the field")).toBeVisible();
  expect(lookups).toContainEqual({ mode: "feed", url: "https://jackherrington.com/rss/" });
  await dialog.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(dialog.getByText("Feed added.")).toBeVisible();
  await dialog.getByRole("button", { name: "Atom", exact: true }).click();
  await dialog.getByLabel("Atom feed URL").fill("example.org/articles.atom?lang=es");
  await dialog.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(dialog.getByText("Feed added.")).toBeVisible();
  await dialog.getByRole("button", { name: "PubMed", exact: true }).click();
  await dialog.getByLabel("Follow new papers by").fill("neuroscience");
  await dialog.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(dialog.getByText("Feed added.")).toBeVisible();
  expect(follows).toEqual([{ url: "https://notes.example/rss/" }, { url: "https://jackherrington.com/rss/" },
    { url: "https://example.org/articles.atom?lang=es" },
    { research: { provider: "pubmed", mode: "keyword", term: "neuroscience" } }]);
});

test("link-only subscriptions open at the publisher and stay out of the reader", async ({ page }, testInfo) => {
  await mockReader(page);
  let read = false, articleRequests = 0;
  const url = "https://medium.com/@writer/an-essay";
  await page.context().route(url, (route) => route.fulfill({ body: "Original" }));
  await page.route("**/api/reader-feeds/**", (route) => {
    const req = route.request();
    if (req.url().endsWith("/inbox")) return route.fulfill({ json: {
      sources: [{ id: "writer", url: "https://medium.com/feed/@writer", folder: "", title: "Writer", unread: +!read }],
      items: [{ id: "essay", source: "writer", date: "2026-12-20", title: "An essay", kind: "link", unread: !read, url }],
    } });
    if (req.url().endsWith("/read")) read = req.postDataJSON().read;
    else articleRequests++;
    return route.fulfill({ json: {} });
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/reader/audiobooks");
  await expect(page.getByRole("button", { name: "Account settings" })).toBeVisible();
  await page.getByRole("button", { name: "Light", exact: true }).click();
  await page.getByRole("button", { name: /^Subscriptions/ }).click();
  const dialog = page.getByRole("dialog", { name: "Subscriptions" });
  await expect(dialog.getByText("An essay")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("sources-light.png") });
  await expect(dialog.getByRole("button", { name: "Open in reader" })).toHaveCount(0);
  const popup = page.waitForEvent("popup");
  await dialog.getByRole("button", { name: /Open on site/ }).click();
  const original = await popup;
  await expect(original).toHaveURL(url);
  await original.close();
  await expect(dialog.getByRole("button", { name: "Mark unread" })).toBeVisible();
  expect(articleRequests).toBe(0);
});

test("WordPress trending topics, author feeds and imports work without an automatic follow", async ({ page }, testInfo) => {
  await mockReader(page);
  const post = { title: "My essay", url: "https://notes.example/posts/7", author: "Ada", site: "https://notes.example",
    publication: "Science news", siteId: "5", postId: "7", authorFeed: "https://notes.example/author/ada/feed/", excerpt: "An essay" };
  const requests: unknown[] = [];
  await page.route("**/api/reader-feeds/**", (route) => {
    const req = route.request();
    const data = req.postDataJSON();
    if (req.url().endsWith("/inbox")) return route.fulfill({ json: { sources: [], items: [], more: false } });
    requests.push(data);
    if (data.mode === "trending") return route.fulfill({ json: { topics: ["astronomy"] } });
    if (data.mode === "wordpress-import") return route.fulfill({ json: { title: "Science news", feed: "https://notes.example/feed/",
      post: { ...post, id: "id7", source: "s", kind: "article" }, text: "Here is the complete astronomy essay." } });
    if (data.mode === "feed") return route.fulfill({ json: { title: "Posts by Ada", feed: data.url, posts: [] } });
    return route.fulfill({ json: { posts: [post] } });
  });
  await page.goto("/reader/audiobooks");
  await expect(page.getByRole("button", { name: "Account settings" })).toBeVisible();
  await page.getByRole("button", { name: /^Subscriptions/ }).click();
  const dialog = page.getByRole("dialog", { name: "Subscriptions" });
  await dialog.getByRole("button", { name: "WordPress", exact: true }).click();
  await dialog.getByRole("button", { name: "astronomy" }).click();
  await expect(dialog.getByText("My essay")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("topic.png") });
  await dialog.getByRole("button", { name: "More by Ada" }).click();
  await expect(dialog.getByText("Posts by Ada")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Follow", exact: true })).toBeEnabled();
  await dialog.getByRole("button", { name: "Clear" }).click();
  await dialog.getByRole("button", { name: "astronomy" }).click();
  await dialog.getByRole("button", { name: "Science news" }).click();
  await dialog.getByLabel("Search this publication").fill("Galaxies");
  await dialog.getByRole("button", { name: "Find posts" }).click();
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.locator("article")).toContainText("complete astronomy essay");
  expect(requests).toContainEqual({ mode: "wordpress", topic: "astronomy" });
  expect(requests).toContainEqual({ mode: "wordpress", site: post.site, search: "Galaxies" });
  expect(requests).toContainEqual({ mode: "feed", url: post.authorFeed });
  expect(requests.at(-1)).toEqual({ mode: "wordpress-import", site: post.site, siteId: "5", postId: "7", url: post.url });
});

test("paste a feed in the library modal, read, search and organize", async ({ page }) => {
  await mockReader(page);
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
  const input = dialog.getByLabel("Publication or profile");
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(page.locator("h1", { hasText: "Your library" })).toBeVisible();
  await expect(page).toHaveURL(/\/reader\/audiobooks$/);
  await dialog.getByRole("button", { name: "Substack", exact: true }).click();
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
  await input.fill(feedUrl);
  await expect(preview).toHaveCount(0);
  await input.fill("https://substack.com/@raphaelsebban");
  await dialog.getByRole("button", { name: "Follow", exact: true }).click();
  await expect(preview).toHaveCount(0);
  await page.getByRole("button", { name: "Open in reader" }).click();
  await expect(page.getByText(/complete text of the small experiment/).first()).toBeVisible();
  const credit = page.locator('[class*="articleCredit"]');
  await expect(credit).toHaveCSS("background-color", "rgb(20, 29, 52)");
  await expect(credit.getByRole("link", { name: /Field Notes/ })).toHaveCSS("color", "rgb(175, 196, 255)");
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

test("notifications detect feed arrivals, keep seen separate from read and open the article", async ({ page }, testInfo) => {
  await mockReader(page);
  let title = "", read = false, fail = false;
  await page.route("**/api/reader-feeds/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/inbox")) {
      if (fail) return route.fulfill({ status: 503, json: { error: "unavailable" } });
      return route.fulfill({ json: {
        sources: [{ id: "notes", title: "Field Notes", url: "https://example.org/rss", folder: "", unread: +!read }],
        items: title ? [{ id: "story", source: "notes", title, date: "2026-12-20", unread: !read }] : [],
      } });
    }
    if (path.endsWith("/read")) {
      expect(route.request().postDataJSON()).toEqual({ source: "notes", id: "story", read: true });
      read = true;
      return route.fulfill({ json: { ok: true } });
    }
    if (path.endsWith("/article/notes/story")) return route.fulfill({ json: { text: "A new post from the field appeared today." } });
    return route.abort();
  });
  await page.goto("/reader/audiobooks");
  const bell = page.getByRole("button", { name: /^Notifications/ });
  const dialog = page.getByRole("dialog", { name: "Notifications" });
  await bell.click();
  await expect(dialog.getByText("You’re all caught up")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(bell).toBeFocused();
  title = "A winter afternoon";
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(bell).toHaveAccessibleName("Notifications, 1 unseen");
  await bell.click();
  await expect(dialog.getByRole("button", { name: /A winter afternoon/ })).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath("notifications.png") });
  await dialog.getByRole("button", { name: "Mark all as seen" }).click();
  expect(read).toBe(false);
  await page.reload();
  await bell.click();
  await expect(dialog.getByText(title)).toBeVisible();
  await expect(dialog.getByText("No unseen notifications")).toBeVisible();
  await dialog.getByRole("button", { name: "Close notifications" }).click();
  fail = true;
  await bell.click();
  await expect(dialog.getByText(title)).toBeVisible();
  const retry = dialog.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  fail = false;
  await retry.click();
  await expect(retry).toBeHidden();
  await dialog.getByRole("button", { name: /A winter afternoon/ }).click();
  await expect(page.locator("article")).toContainText("A new post from the field");
  await expect.poll(() => read).toBe(true);
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await expect(bell).toHaveAccessibleName("Notifications");
  await expect(page.getByRole("navigation", { name: "Folders" }).getByRole("button", { name: /Field Notes/ }))
    .toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("button", { name: /Organize A winter afternoon/ })).toBeVisible();
});

test("each subscription has a live root folder and saves posts there across reloads", async ({ page }) => {
  await mockReader(page);
  const sources = [
    { id: "ada", title: "Field Notes", folder: "Essays", url: "https://ada.substack.com/feed", unread: 1 },
    { id: "news", title: "Field Notes", folder: "Essays", url: "https://example.org/news", unread: 1 },
  ];
  let opened = 0, marked = false;
  await page.route("**/api/reader-feeds/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/inbox")) {
      const { source, page } = request.postDataJSON();
      const items = source ? [{ id: `${source}-${page}`, source, title: `${source} post ${page}`,
        unread: !marked, date: "2026-12-10", kind: "article", url: "https://example.org/post" }] : [];
      return route.fulfill({ json: { sources, items, more: source === "ada" && page === 0 } });
    }
    if (path.endsWith("/article/ada/ada-1")) {
      opened++;
      return route.fulfill({ json: { text: "This is an older post from Ada." } });
    }
    if (path.endsWith("/read")) {
      marked = true;
      return route.fulfill({ json: { ok: true } });
    }
    return route.abort();
  });
  await page.goto("/reader/audiobooks");
  const folders = page.getByRole("navigation", { name: "Folders" });
  const ada = folders.getByRole("button", { name: /Ada’s Substack/ });
  const news = folders.getByRole("button", { name: /Field Notes/ });
  await expect(folders.getByRole("button")).toHaveCount(2);
  await news.click();
  await expect(page.getByRole("button", { name: /news post 0/ })).toBeVisible();
  await ada.click();
  await expect(page.getByRole("button", { name: /ada post 0/ })).toBeVisible();
  await page.getByRole("button", { name: "Older posts" }).click();
  expect(opened).toBe(0);
  await page.getByRole("button", { name: /ada post 1/ }).click();
  await expect(page.locator("article")).toContainText("an older post from Ada");
  await expect.poll(() => marked).toBe(true);
  await page.reload();
  await expect(folders.getByRole("button")).toHaveCount(2);
  const saved = page.getByRole("button", { name: "Organize ada post 1" });
  await expect(saved).toHaveCount(0);
  await news.click();
  await expect(saved).toHaveCount(0);
  await ada.click();
  await expect(saved).toBeVisible();
  await page.getByRole("button", { name: "Older posts" }).click();
  await expect(page.getByText("No more posts on this page.")).toBeVisible();
  await expect(page.getByText("ada post 1", { exact: true })).toHaveCount(1);
  expect(opened).toBe(1);
});

test("the first feed load is quiet and later arrivals survive a reload", async ({ page }) => {
  await mockReader(page);
  const posts = ["From the archive"];
  let followed = true;
  await page.route("**/api/reader-feeds/inbox", (route) => route.fulfill({ json: {
    sources: followed ? [{ id: "notes", title: "Field Notes", pending: false, unread: posts.length }] : [],
    items: followed ? posts.map((title, index) => ({
      id: `article-${index}`, title, source: "notes", date: `2026-12-${10 + index}`, unread: true,
    })) : [],
  } }));
  await page.goto("/reader/audiobooks");
  const bell = page.getByRole("button", { name: /^Notifications/ });
  const dialog = page.getByRole("dialog", { name: "Notifications" });
  await bell.click();
  await expect(dialog.getByText(posts[0])).toBeVisible();
  await expect(dialog.getByText("No unseen notifications")).toBeVisible();
  posts.push("New this week");
  await page.reload();
  await expect(bell).toHaveAccessibleName("Notifications, 1 unseen");
  await bell.click();
  await expect(dialog.getByRole("button", { name: /New this week/ })).toBeVisible();
  await page.keyboard.press("Escape");
  followed = false;
  await bell.click();
  await expect(dialog.getByText("You’re all caught up")).toBeVisible();
});

test("a watched Drive folder notifies once for a new file and skips updates", async ({ page }, testInfo) => {
  await mockReader(page);
  let files: string[] = [], downloads = 0;
  let updatedAt = "2026-12-01T00:00:00Z";
  await page.route("**/api/reader-feeds/inbox", (route) => route.fulfill({ json: { sources: [], items: [] } }));
  await page.route("**/api/reader-lms/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/connections")) return route.fulfill({ json: {
      available: { google_drive: true },
      connections: [{ provider: "google_drive", status: "connected", connected: true, watchFolderId: "weekly" }],
    } });
    if (path.endsWith("/tree")) return route.fulfill({ json: {
      provider: "google_drive", folders: [{ key: "root", name: "Google Drive" }],
      files: files.map((id) => ({ key: `file:${id}`, name: "Weekly report.txt", mimeType: "text/plain",
        folderKey: "root", downloadId: id, updatedAt })),
    } });
    if (path.endsWith("/download")) {
      downloads++;
      return route.fulfill({ contentType: "text/plain", body: "The weekly report arrived from a shared folder today." });
    }
    return route.abort();
  });
  await page.setViewportSize({ width: 320, height: 740 });
  const tree = page.waitForResponse("**/connections/google_drive/tree");
  await page.goto("/reader/audiobooks");
  await tree;
  const bell = page.getByRole("button", { name: /^Notifications/ });
  await expect(bell).toHaveAccessibleName("Notifications");
  await page.getByRole("button", { name: "Light", exact: true }).click();
  files = ["weekly"];
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(bell).toHaveAccessibleName("Notifications, 1 unseen");
  await page.reload();
  await expect(bell).toHaveAccessibleName("Notifications, 1 unseen");
  await bell.click();
  const dialog = page.getByRole("dialog", { name: "Notifications" });
  await expect(dialog.getByRole("button", { name: /Google Drive/ })).toHaveCount(1);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
  await page.screenshot({ path: testInfo.outputPath("drive-notifications.png") });
  await dialog.getByRole("button", { name: /Google Drive/ }).click();
  await expect(page.locator("article")).toContainText("weekly report arrived");
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await expect(bell).toHaveAccessibleName("Notifications");
  updatedAt = "2026-12-02T00:00:00Z";
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => downloads).toBe(2);
  await bell.click();
  await expect(dialog.getByText("No unseen notifications")).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Google Drive/ })).toHaveCount(1);
});
