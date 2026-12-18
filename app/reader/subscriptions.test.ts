import test from "node:test";
import assert from "node:assert/strict";
import { directory, feedRequest, followed, knownFeeds, searchDirectory, type Source } from "./subscriptions";
import { parseSubscriptionText } from "./importers";
import { GET, POST } from "../api/reader-feeds/[...path]/route";

test("directory matches names, subjects, publications and accented writers", () => {
  assert.equal(searchDirectory("Mollick", "Substack")[0].title, "One Useful Thing");
  assert.equal(searchDirectory("Lenny's", "")[0].title, "Lenny’s Newsletter");
  assert.equal(searchDirectory("neurosci", "PubMed")[0].target.research?.mode, "subject");
  assert.equal(searchDirectory("PLOS", "Technology").length, 0);
  assert.equal(knownFeeds("eff.org")[0].target.url, "https://www.eff.org/rss/updates.xml");
  assert.equal(knownFeeds("https://www.globalvoices.org/").length, 2);
  assert.equal(knownFeeds("https://medium.com/@writer").length, 0);
  assert.equal(knownFeeds("https://www.eff.org.evil.example/").length, 0);
  assert.ok(directory.every((p) => !p.target.url || new URL(p.target.url).protocol === "https:"));
  const research = { provider: "pubmed", mode: "keyword", term: "Memory" } as const;
  assert.equal(followed({ research } as Source, { research }), true);
  assert.equal(followed({ research } as Source, { research: { ...research, mode: "author" } }), false);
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
