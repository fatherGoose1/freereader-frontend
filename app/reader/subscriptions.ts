export type Research = { provider: "arxiv" | "pubmed"; mode: "keyword" | "author" | "subject"; term: string };
export type Target = { url: string; research?: never } | { research: Research; url?: never };
export type Publication = {
  title: string; description: string; category: string; target: Target; mark: string;
};
export type Source = {
  id: string; title: string; url: string; folder: string; unread: number; research: Research | null;
  pending: boolean; error: string | null; checked: string | null;
};
export type Article = {
  id: string; source: string; date: string; title: string; author: string | null; url: string | null;
  excerpt: string; kind: "summary" | "abstract" | "article"; unread: boolean;
};
export type Inbox = {
  sources: Source[]; items: Article[]; more: boolean; digest: boolean; digestAvailable: boolean;
  subjects: Record<string, string>;
};
export type Filters = { source: string; folder: string; unread: boolean; page: number };
export const allItems: Filters = { source: "", folder: "", unread: false, page: 0 };

function publication(category: string, mark: string, title: string, description: string, url: string): Publication {
  return { category, title, description, mark, target: { url } };
}

function subject(provider: Research["provider"], term: string, title: string, description: string): Publication {
  const arxiv = provider === "arxiv";
  return { category: arxiv ? "arXiv" : "PubMed", mark: arxiv ? "aX" : "PM", title, description,
    target: { research: { provider, mode: "subject", term } } };
}

// Publisher access notes and verification links are in SUBSCRIPTIONS.md.
export const directory = [
  publication("Substack", "OU", "One Useful Thing", "Ethan Mollick on AI, education and work", "https://www.oneusefulthing.org/feed"),
  publication("News", "GV", "Global Voices", "International news from local writers", "https://globalvoices.org/feed/"),
  publication("Technology", "EFF", "EFF Deeplinks", "Digital rights, privacy and security", "https://www.eff.org/rss/updates.xml"),
  publication("WordPress", "N", "NASA", "Space exploration and science news", "https://www.nasa.gov/feed/"),
  publication("Medium", "M", "Technology on Medium", "Ideas and essays from technology writers", "https://medium.com/feed/tag/technology"),
  publication("Journals", "P", "PLOS Biology", "Open access research in the life sciences", "https://journals.plos.org/plosbiology/feed/atom"),
  subject("arxiv", "cs.AI", "Artificial intelligence", "New AI preprints in computer science"),
  subject("pubmed", "Neurosciences", "Neurosciences", "Brain and nervous system research"),
  publication("Substack", "PE", "The Pragmatic Engineer", "Gergely Orosz on software engineering", "https://newsletter.pragmaticengineer.com/feed"),
  publication("News", "NI", "NIST News", "Science, engineering and technology standards", "https://www.nist.gov/news-events/news/rss.xml"),
  publication("Substack", "L", "Lenny’s Newsletter", "Lenny Rachitsky on product and growth", "https://www.lennysnewsletter.com/feed"),
  publication("WordPress", "CC", "Creative Commons", "Open culture, publishing and copyright", "https://creativecommons.org/feed/"),
  publication("Journals", "P", "PLOS ONE", "Peer-reviewed research across disciplines", "https://journals.plos.org/plosone/feed/atom"),
  publication("Medium", "M", "Science on Medium", "Discoveries and science writing", "https://medium.com/feed/tag/science"),
  publication("Technology", "GV", "Global Voices · Technology", "Technology, society and digital activism", "https://globalvoices.org/-/topics/technology/feed/"),
  publication("Substack", "CP", "Construction Physics", "Brian Potter on buildings and infrastructure", "https://www.construction-physics.com/feed"),
  subject("arxiv", "cs.LG", "Machine learning", "Learning algorithms and applications"),
  subject("pubmed", "Diabetes Mellitus", "Diabetes", "Clinical and metabolic research"),
  publication("Substack", "NB", "Not Boring", "Packy McCormick on business and startups", "https://www.notboring.co/feed"),
];

const normalize = (s: string) => s.toLowerCase().normalize("NFKD").replace(/\p{M}|['’]/gu, "");
// Offer verified feed links even when a publisher's homepage has no
// <link rel="alternate"> or only its www address resolves.
export function knownFeeds(address: string) {
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`); }
  catch { return []; }
  if (url.username || url.password || url.port || url.search) return [];
  const site = (u: URL) => u.hostname.replace(/^www\./, "");
  return directory.filter(({ target }) => {
    if (!target.url) return false;
    const feed = new URL(target.url);
    return site(feed) === site(url) && (url.pathname === "/" || url.pathname === feed.pathname);
  });
}

export function searchDirectory(query: string, category: string) {
  const words = normalize(query.trim()).split(/\s+/);
  return directory.filter((p) => (!category || p.category === category) && words.every((word) =>
    normalize(`${p.title} ${p.description} ${p.category} ${p.target.url ?? p.target.research.term}`).includes(word)));
}

export function followed(source: Source, target: Target) {
  if (target.url !== undefined) return source.url === target.url;
  const { provider, mode, term } = target.research;
  return source.research?.provider === provider && source.research.mode === mode && source.research.term === term;
}

export function license(url: string | null) {
  if (!url || !URL.canParse(url)) return;
  const host = new URL(url).hostname;
  if (host === "globalvoices.org") return "https://creativecommons.org/licenses/by/3.0/";
  if (["www.eff.org", "creativecommons.org", "journals.plos.org"].includes(host)) return "https://creativecommons.org/licenses/by/4.0/";
}

export function feedMessage(code: string) {
  const messages: Record<string, string> = {
    invalid_opml: "Choose an OPML file that contains public subscriptions.",
    invalid_xml: "This file isn’t valid feed XML.",
    invalid_url: "Enter a public website or feed address.",
    restricted: "This publisher or address doesn’t allow access.",
    not_feed: "No feed found. Try a direct feed link.",
    redirect_limit: "Too many redirects. Try the publisher’s direct RSS or Atom link.",
    robots_unavailable: "We couldn’t check the publisher’s access rules. We’ll retry automatically.",
    not_found: "This article or subscription is no longer available.",
    too_large: "The publisher’s feed is too large to import.",
    request_too_large: "Choose an OPML file under 2 MB.",
    invalid_query: "Try a shorter name or topic without search operators.",
    invalid_subject: "Choose a suggested subject or enter an arXiv category code.",
    rate_limited: "Too many requests. Try again in a minute.",
    unauthorized: "Sign in again to see your subscriptions.",
    limit: "You can follow up to 500 sources. Try a smaller list.",
    publisher_busy: "Waiting for the publisher. We’ll retry automatically.",
    unavailable: "Source unavailable. We’ll retry automatically.",
    digest_unavailable: "Daily email is unavailable right now.",
  };
  return messages[code] ?? "Couldn’t update subscriptions. Please try again.";
}

export async function feedRequest<T>(token: string, path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/reader-feeds/${path}`, {
    method, signal, cache: "no-store", redirect: "error",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": body instanceof Blob ? "text/x-opml" : "application/json" },
    body: body instanceof Blob ? body : JSON.stringify(body),
  });
  if (path === "export" && response.ok) return await response.blob() as T;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(feedMessage(data?.error));
  return data;
}
