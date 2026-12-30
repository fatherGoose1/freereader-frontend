import { lmsFolderId } from "./driveLibrary";
import type { LibraryFolder } from "./types";

export type Source = {
  id: string; title: string; url: string; folder: string; unread: number;
  research: { provider: "arxiv" | "pubmed"; term: string } | null;
  pending: boolean; error: string | null; checked: string | null;
};
export type Article = {
  id: string; source: string; date: string; title: string; author: string | null; url: string | null;
  excerpt: string; kind: "summary" | "abstract" | "article" | "link"; unread: boolean;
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

export const feedPlatforms = ["WordPress", "Ghost", "Medium", "Substack", "RSS", "Atom"] as const;
export type FeedPlatform = typeof feedPlatforms[number];
export type SourceChoice = FeedPlatform | "arXiv" | "PubMed";
export type FollowRequest = { url: string } | { research: { provider: "arxiv" | "pubmed"; mode: string; term: string } };

export function platformAddress(platform: FeedPlatform, input: string) {
  const value = input.trim();
  if (platform === "RSS" || platform === "Atom") return feedAddress(value);
  // Ghost's @index (or a custom profile name) represents the whole publication.
  // Parse only complete social handles, never credentials or email addresses.
  if (platform === "Ghost" && value.startsWith("@") && value.includes("@", 1)) {
    const domain = value.match(/^@[\w.-]{1,100}@([a-z0-9.-]{1,253})$/i)?.[1].toLowerCase();
    if (!domain || !/\.[a-z][a-z0-9-]+$/.test(domain) ||
        !domain.split(".").every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) return null;
    return `https://${domain}/rss/`;
  }
  if (platform === "Medium") {
    if (/^@[\w.-]+$/.test(value)) return `https://medium.com/feed/${value}`;
    if (/^#[\w-]+(?:\s+[\w-]+)*$/.test(value)) return `https://medium.com/feed/tag/${value.slice(1).toLowerCase().replace(/\s+/g, "-")}`;
    if (/^[\w-]+$/.test(value)) return `https://medium.com/feed/${value.toLowerCase()}`;
  }
  if (/^@?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(value)) {
    const slug = value.replace(/^@/, "").toLowerCase();
    if (platform === "Substack") return `https://${slug}.substack.com/feed`;
    if (platform === "WordPress") return `https://${slug}.wordpress.com/feed/`;
    if (platform === "Ghost") return `https://${slug}.ghost.io/rss/`;
  }
  const address = feedAddress(value);
  if (!address) return null;
  const { hostname, origin, pathname } = new URL(address);
  const path = pathname.replace(/\/+$/, "");
  if (platform === "Medium" && /^(www\.)?medium\.com$/.test(hostname)) {
    if (path.startsWith("/feed/")) return address;
    const page = path.match(/^\/(@[\w.-]+|tag\/[\w-]+|[\w-]+(?:\/tagged\/[\w-]+)?)(?:\/[^/]+)?$/);
    return page ? `https://medium.com/feed/${page[1]}` : null;
  }
  if (platform === "Substack" && /^(www\.)?substack\.com$/.test(hostname)) return null;
  if (/\/(feed(?:\/atom)?|rss|atom)$/i.test(path) || /\.xml$/i.test(path)) return address;
  if (platform === "Ghost") {
    if (!path || /^\/(tag|author)\/[^/]+$/.test(path)) return `${origin}${path}/rss/`;
    return `${origin}/rss/`;
  }
  if (platform === "WordPress") {
    if (!path || /^\/(category|author|tag)\/.+$/.test(path)) return `${origin}${path}/feed/`;
    return address; // Let HTML autodiscovery handle installations in subdirectories.
  }
  return `${origin}/feed`;
}

export function pendingPlatform(address: string): FeedPlatform {
  const link = feedAddress(address);
  if (!link) return "RSS";
  const { hostname, pathname } = new URL(link);
  if (hostname.endsWith(".substack.com")) return "Substack";
  if (hostname === "medium.com" || hostname.endsWith(".medium.com")) return "Medium";
  if (hostname.endsWith(".wordpress.com")) return "WordPress";
  if (hostname.endsWith(".ghost.io")) return "Ghost";
  return /\/atom(?:\.xml)?\/?$/.test(pathname) ? "Atom" : "RSS";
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
    invalid_url: "Enter a public feed URL or a valid source name.",
    invalid_query: "Check your search and try again.",
    invalid_subject: "Enter an arXiv subject code, such as cs.AI.",
    invalid_response: "This source didn’t return a public listing. Try its feed URL.",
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
  if (item.kind === "link") {
    if (item.url) window.open(item.url, "_blank", "noopener,noreferrer");
  } else {
    const { text } = await feedRequest<{ text: string }>(token, `article/${source.id}/${item.id}`, "GET", undefined, signal);
    signal.throwIfAborted();
    await open(item, source, text, signal);
  }
  // Opening the reader unmounts the dialog and cancels its signal.
  if (item.unread) await feedRequest(token, "read", "PUT", { id: item.id, source: source.id, read: true });
}
