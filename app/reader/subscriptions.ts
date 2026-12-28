import { lmsFolderId } from "./driveLibrary";
import type { LibraryFolder } from "./types";

export type Source = {
  id: string; title: string; url: string; folder: string; unread: number;
  research: { provider: "arxiv" | "pubmed"; term: string } | null;
  pending: boolean; error: string | null; checked: string | null;
};
export type Article = {
  id: string; source: string; date: string; title: string; author: string | null; url: string | null;
  excerpt: string; kind: "summary" | "abstract" | "article"; unread: boolean;
};
export type Inbox = { sources: Source[]; items: Article[]; more: boolean };
export type Filters = { source: string; folder: string; unread: boolean; page: number };
export const allItems: Filters = { source: "", folder: "", unread: false, page: 0 };

export function feedFolderName(source: Source) {
  const address = feedAddress(source.url || "");
  const host = address ? new URL(address).hostname : "";
  const handle = host.match(/^([a-z0-9-]+)\.substack\.com$/)?.[1];
  if (handle && handle !== "www") return `${handle[0].toUpperCase()}${handle.slice(1)}’s Substack`;
  const title = source.title.trim().replace(/\s+/g, " ");
  const label = title && title !== source.url ? title : host.replace(/^www\./, "") || "RSS feed";
  return Array.from(label).slice(0, 80).join("");
}

// Use the same owner, provider and source key as iOS, even after a feed rename.
export async function feedFolder(owner: string, source: Source): Promise<LibraryFolder> {
  const id = await lmsFolderId(owner.toLowerCase(), "rss", source.id);
  const now = new Date().toISOString();
  return { id, name: feedFolderName(source), driveOwnerId: owner, createdAt: now, updatedAt: now };
}

function substackFeed(url: URL) {
  const { hostname, pathname } = url;
  if (hostname === "substack.com" || hostname === "www.substack.com") {
    const profile = pathname.match(/^\/@([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\/?$/i);
    if (profile) return `https://${profile[1].toLowerCase()}.substack.com/feed`;
  } else if (/^[a-z0-9-]+\.substack\.com$/.test(hostname) && /^\/(?:about\/?|archive\/?|p\/[^/]+\/?)?$/.test(pathname)) {
    return `https://${hostname}/feed`;
  }
}

// Preserve direct feed paths and queries. The server validates public access.
export function feedAddress(input: string) {
  const value = input.trim();
  if (!value || /[\s\\]/.test(value)) return null;
  const address = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(address);
    if (!url.hostname.includes(".") || url.username || url.password || url.port || address.length > 2048) return null;
    if (/\/private(?:\/|$)/i.test(url.pathname) ||
      [...url.searchParams.keys()].some((key) => /token|password|secret|signature|api.?key|oauth|access_key|^auth$|^key$/i.test(key))) return null;
    return substackFeed(url) ?? address;
  } catch {
    return null;
  }
}

const normalize = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}|['’]/gu, "");
export function searchSources(sources: Source[], query: string) {
  const words = normalize(query.trim()).split(/\s+/);
  return sources.filter((source) => {
    const text = normalize(`${source.title} ${source.folder} ${source.url} ${source.research?.term ?? ""}`);
    return words.every((word) => text.includes(word));
  });
}

export function license(url: string | null) {
  if (!url || !URL.canParse(url)) return;
  const host = new URL(url).hostname;
  if (host === "globalvoices.org") return "https://creativecommons.org/licenses/by/3.0/";
  if (["www.eff.org", "creativecommons.org", "journals.plos.org"].includes(host)) return "https://creativecommons.org/licenses/by/4.0/";
}

export function feedMessage(code: string) {
  const messages: Record<string, string> = {
    invalid_xml: "This link didn’t return valid feed XML.",
    invalid_url: "Paste a public feed URL or a Substack link.",
    restricted: "This publisher or address doesn’t allow access.",
    not_feed: "No feed found. Try a direct feed link.",
    redirect_limit: "Too many redirects. Try the publisher’s direct RSS or Atom link.",
    robots_unavailable: "We couldn’t check the publisher’s access rules. We’ll retry automatically.",
    not_found: "This article or subscription is no longer available.",
    too_large: "The publisher’s feed is too large to import.",
    rate_limited: "Too many requests. Try again in a minute.",
    unauthorized: "Sign in again to see your subscriptions.",
    limit: "You can follow up to 500 feeds.",
    publisher_busy: "Waiting for the publisher. We’ll retry automatically.",
    unavailable: "Feed unavailable. We’ll retry automatically.",
  };
  return messages[code] ?? "Couldn’t update subscriptions. Please try again.";
}

export async function feedRequest<T>(token: string, path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/reader-feeds/${path}`, {
    method, signal, cache: "no-store", redirect: "error",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (path === "export" && response.ok) return await response.blob() as T;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(feedMessage(data?.error));
  return data;
}

export type OpenArticle = (item: Article, source: Source, text: string, signal: AbortSignal) => Promise<void>;

export async function openFeedArticle(token: string, item: Article, source: Source, signal: AbortSignal, open: OpenArticle) {
  const { text } = await feedRequest<{ text: string }>(token, `article/${source.id}/${item.id}`, "GET", undefined, signal);
  signal.throwIfAborted();
  await open(item, source, text, signal);
  // Opening the reader unmounts the dialog and cancels its signal.
  if (item.unread) await feedRequest(token, "read", "PUT", { id: item.id, source: source.id, read: true });
}
