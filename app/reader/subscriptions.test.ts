import test from "node:test";
import assert from "node:assert/strict";
import { feedAddress, feedFolder, feedFolderName, feedRequest, pendingPlatform, platformAddress, searchSources, type Source } from "./subscriptions";
import { parseSubscriptionText } from "./importers";
import { GET, POST } from "../api/reader-feeds/[...path]/route";

test("feed submission keeps the user's path and query and rejects non-links", () => {
  assert.equal(feedAddress(" example.org/custom.xml?lang=es "), "https://example.org/custom.xml?lang=es");
  const link = "https://medium.com/feed/@my-writer?format=atom";
  assert.equal(feedAddress(link), link);
  for (const invalid of ["", "quantum physics", "PubMed", "javascript:alert(1)", "https://user:pass@example.org/", "example.org/rss?token=abc"]) {
    assert.equal(feedAddress(invalid), null);
  }
});

test("Substack profiles and publication pages resolve to the public RSS feed", () => {
  const feed = "https://raphaelsebban.substack.com/feed";
  for (const link of [
    "https://substack.com/@raphaelsebban",
    " www.substack.com/@RaphaelSebban/?utm_source=share#profile ",
    "raphaelsebban.substack.com",
    "https://raphaelsebban.substack.com/p/a-post?utm_source=share",
    "https://raphaelsebban.substack.com/archive/",
    feed,
  ]) assert.equal(feedAddress(link), feed);
  assert.equal(feedAddress("substack.com/@my-notes2"), "https://my-notes2.substack.com/feed");
  assert.equal(feedAddress("https://substack.com/@writer?token=secret"), null);
  for (const link of [
    `${feed}?lang=en`,
    "https://substack.com.evil.example/@writer",
    "https://notsubstack.com/@writer",
    "https://substack.com/@writer.example",
    "https://substack.com/@writer%2Fother",
  ]) assert.equal(feedAddress(link), link);
});

test("Ghost social handles resolve to the publication feed, never to an author or a credentialed URL", () => {
  assert.equal(platformAddress("Ghost", " @index@jackherrington.com "), "https://jackherrington.com/rss/");
  assert.equal(platformAddress("Ghost", "@news-room@Blog.EXAMPLE.org"), "https://blog.example.org/rss/");
  assert.equal(platformAddress("Ghost", "@notes"), "https://notes.ghost.io/rss/");
  for (const value of ["@index@localhost", "@index@127.0.0.1", "@index@site.example:8080",
    "@name@site.example/private", "@index@site.example?key=unsafe", "@@site.example",
    "@index@one..example", "@a@b@site.example", "user@site.example", "https://user@site.example"]) {
    assert.equal(platformAddress("Ghost", value), null, value);
  }
});

test("platform lookups resolve public feeds without changing direct RSS or Atom addresses", () => {
  assert.equal(platformAddress("WordPress", "notes"), "https://notes.wordpress.com/feed/");
  assert.equal(platformAddress("WordPress", "news.example/author/ada"), "https://news.example/author/ada/feed/");
  assert.equal(platformAddress("WordPress", "news.example/category/science/"), "https://news.example/category/science/feed/");
  assert.equal(platformAddress("Ghost", "notes"), "https://notes.ghost.io/rss/");
  assert.equal(platformAddress("Ghost", "notes.example/tag/reading/"), "https://notes.example/tag/reading/rss/");
  assert.equal(platformAddress("Ghost", "notes.example/author/mary"), "https://notes.example/author/mary/rss/");
  assert.equal(platformAddress("Medium", "@a.writer"), "https://medium.com/feed/@a.writer");
  assert.equal(platformAddress("Medium", "#Science"), "https://medium.com/feed/tag/science");
  assert.equal(platformAddress("Medium", "the-publication"), "https://medium.com/feed/the-publication");
  assert.equal(platformAddress("Medium", "medium.com/news/tagged/books"), "https://medium.com/feed/news/tagged/books");
  assert.equal(platformAddress("Medium", "medium.com/@ada/my-post"), "https://medium.com/feed/@ada");
  assert.equal(platformAddress("Substack", "@ada"), "https://ada.substack.com/feed");
  for (const name of ["RSS", "Atom"] as const) {
    assert.equal(platformAddress(name, "site.example/posts.xml?lang=de"), "https://site.example/posts.xml?lang=de");
  }
  for (const name of ["RSS", "Atom", "Ghost", "Medium", "WordPress", "Substack"] as const) {
    assert.equal(platformAddress(name, "https://example.org/?token=secret"), null);
    assert.equal(platformAddress(name, "javascript:alert('hi')"), null);
  }
  assert.equal(pendingPlatform("https://medium.com/feed/@ada"), "Medium");
  assert.equal(pendingPlatform("https://example.org/feed/atom/"), "Atom");
});

test("feed search only matches the reader's sources by name, folder or URL", () => {
  const feed = { title: "Renée’s Notes", url: "https://example.org/feed", folder: "Essays" } as Source;
  assert.deepEqual(searchSources([feed], "renee's essays"), [feed]);
  assert.deepEqual(searchSources([feed], "example.org"), [feed]);
  assert.deepEqual(searchSources([feed], "pubmed"), []);
  assert.deepEqual(searchSources([], ""), []);
});

test("RSS folders match iOS, stay distinct by source and account, and ignore subscription groups", async () => {
  const source = { id: "src-1", url: "https://substack.com/@Ada", title: "Notes", folder: "Essays" } as Source;
  const folder = await feedFolder("owner-a", source);
  assert.equal(folder.name, "Ada’s Substack");
  assert.equal(folder.parentId, undefined);
  assert.equal(folder.id, "9c23b0f0-f0eb-5707-8b05-55acd55db8b4");
  assert.equal(folder.driveOwnerId, "owner-a");
  assert.equal((await feedFolder("owner-a", { ...source, title: "Renamed" })).id, folder.id);
  assert.notEqual((await feedFolder("owner-a", { ...source, id: "src-2" })).id, folder.id);
  assert.notEqual((await feedFolder("owner-b", source)).id, folder.id);
  assert.equal(feedFolderName({ ...source, url: "https://ada.substack.com/feed" }), folder.name);
  assert.equal(feedFolderName({ ...source, url: "https://ada.substack.com.example.org/feed" }), "Notes");
  assert.equal(feedFolderName({ ...source, title: " ", url: "https://www.example.org/rss" }), "example.org");
});

test("subscription text is chunked as inert plain text, including short summaries", () => {
  const book = parseSubscriptionText("Short!\n\n<b>Example</b> " + "Longer. ".repeat(100), "Heading");
  assert.equal(book.format, "txt");
  assert.ok(book.blocks.some((b) => b.text.includes("<b>Example</b>")));
  assert.ok(book.blocks.length > 2 && book.blocks.every((b) => !b.isHeading));
});

test("feed proxy enforces authentication, safely bounds uploads and forwards raw OPML", async (t) => {
  const params = (path: string) => ({ params: Promise.resolve({ path: [path] }) });
  const headers = { Authorization: "Bearer test-token" };
  const url = "http://localhost/api/reader-feeds/import";
  const fetch = t.mock.method(globalThis, "fetch", async (target: string, init: RequestInit) => {
    assert.ok(target.endsWith("/api/v1/freereader/feeds/import"));
    assert.equal(new Headers(init.headers).get("Authorization"), headers.Authorization);
    assert.equal(init.redirect, "error");
    assert.equal(await new Response(init.body).text(), "<opml>É</opml>");
    return Response.json({ added: 1 });
  });
  assert.equal((await GET(new Request(url), params("export"))).status, 401);
  assert.equal((await GET(new Request(url, { headers }), params(".."))).status, 400);
  for (const [body, status] of [["a".repeat(2_000_001), 413], ["<opml>É</opml>", 200]] as const) {
    const response = await POST(new Request(url, { method: "POST", headers, body }), params("import"));
    assert.equal(response.status, status);
  }
  assert.equal(fetch.mock.callCount(), 1);
});

test("feed client handles rate limiting without exposing publisher responses", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ error: "rate_limited" }, { status: 429 }));
  await assert.rejects(feedRequest("token", "follow", "POST", {}), /Too many requests/);
});
