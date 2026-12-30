"use client";

import { useEffect, useRef, useState } from "react";
import ReaderIcon from "./ReaderIcon";
import {
  feedAddress, feedMessage, feedPlatforms, feedRequest, platformAddress,
  type Article, type FeedPlatform, type FollowRequest, type OpenArticle, type Source, type SourceChoice,
} from "./subscriptions";
import reader from "./reader.module.css";
import styles from "./subscriptions.module.css";

const platforms = {
  WordPress: ["Blogs & topics", "Topic or publication", "Photography or example.wordpress.com"],
  Ghost: ["Independent sites", "Ghost handle or publication URL", "@index@example.com or example.com"],
  Medium: ["Writers & topics", "Author, publication or topic", "@writer, publication, #science or URL"],
  Substack: ["Newsletters", "Publication or profile", "@writer or publication.substack.com"],
  RSS: ["Public feeds", "RSS feed URL", "example.org/feed.xml"],
  Atom: ["Public feeds", "Atom feed URL", "example.org/atom.xml"],
};
const topics = ["Technology", "Science", "Books", "Photography", "Travel", "Design", "Writing", "Health"];

const sourceHelp = {
  WordPress: "Open the blog, author page or category you want to follow and copy its address from your browser.",
  Ghost: <>In <a href="https://ghost.org/explore/" target="_blank" rel="noreferrer">Ghost Explore ↗</a>, open a publication and copy the handle under <strong>On the social web</strong>. You can also paste the publication’s homepage, author page or tag page.</>,
  Medium: "Click a writer’s name or publication title on Medium and copy the page address. You can also enter @username or #topic.",
  Substack: "Open the newsletter’s homepage and copy its address. You can also paste a Substack profile link or @handle.",
  RSS: "Look for the RSS icon or a “Feed” link in the site’s footer. Copy the link, or paste the homepage and we’ll look for a public feed.",
  Atom: "Look for an “Atom” or “Atom feed” link on the site and copy its address. If you can’t find one, try the homepage.",
};

// Original source symbols, independent of publisher logo assets.
function SourceIcon({ name }: { name: SourceChoice }) {
  return <span className={styles.sourceIcon} data-platform={name} aria-hidden="true">
    {name === "WordPress" || name === "Medium" ? name[0] :
      name === "RSS" ? <ReaderIcon name="subscriptions" /> :
      name === "arXiv" || name === "PubMed" ? <ReaderIcon name="school" /> :
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {name === "Ghost" ? <path d="M4 21V10a8 8 0 1 1 16 0v11l-4-3-4 3-4-3zm5-11v2m6-2v2" /> :
          name === "Substack" ? <path d="M4 3h16M4 7h16M3 11h18v10H3zm0 0 9 6 9-6" /> :
          <><ellipse cx="12" cy="12" rx="4" ry="11" transform="rotate(45 12 12)" />
            <ellipse cx="12" cy="12" rx="4" ry="11" transform="rotate(-45 12 12)" />
            <circle cx="12" cy="12" r="1" fill="currentColor" /></>}
      </svg>}
  </span>;
}

export function SourcePicker({ choose, disabled }: { choose: (choice: SourceChoice) => void; disabled: boolean }) {
  return <section aria-label="Subscription sources" className={styles.picker}>
    <h3>Choose a source</h3>
    <div className={styles.grid}>
      {feedPlatforms.map((name) => <button key={name} aria-label={name} disabled={disabled} onClick={() => choose(name)}>
        <SourceIcon name={name} />
        <span>{name}<small>{platforms[name][0]}</small></span>
      </button>)}
    </div>
    <div className={styles.research}>
      <ReaderIcon name="school" /> Research
      <button aria-label="arXiv" disabled={disabled} onClick={() => choose("arXiv")}>arXiv</button>
      <button aria-label="PubMed" disabled={disabled} onClick={() => choose("PubMed")}>PubMed</button>
    </div>
  </section>;
}

type Result = {
  title: string; url: string | null; author?: string; excerpt: string; kind?: Article["kind"]; id?: string;
  publication?: string; site?: string; authorFeed?: string; category?: string; categoryFeed?: string;
  siteId?: string; postId?: string;
};
type Listing = {
  title?: string; feed?: string; posts: Result[]; authorSearch?: boolean;
  authors?: { name: string; feed: string }[];
};
type Browse = { mode: "wordpress"; topic?: string; site?: string; search?: string } | { mode: "feed"; url: string };
type Props = {
  token?: string; initialUrl: string; disabled: boolean; sources: Source[];
  follow: (request: FollowRequest) => void; onOpen: OpenArticle;
};

function FollowButton({ token, disabled, follow, sources, url, label = "Follow" }: Props & { url: string; label?: string }) {
  const following = sources.some((s) => s.url === url);
  return <button type="button" className={`${reader.primaryAction} ${styles.primary}`} disabled={disabled || following || (!url && !!token)}
    onClick={() => follow({ url })}>
    {token && <ReaderIcon name={following ? "check" : "plus"} />}
    {!token ? "Sign in to follow" : following ? "Following" : label}
  </button>;
}

function Research({ name, token, disabled, follow }: Props & { name: "arXiv" | "PubMed" }) {
  const [mode, setMode] = useState("keyword");
  const [term, setTerm] = useState("");
  return <form onSubmit={(event) => {
    event.preventDefault();
    follow({ research: { provider: name === "arXiv" ? "arxiv" : "pubmed", mode, term: term.trim() } });
  }}>
    <label htmlFor="research-term">Follow new papers by</label>
    <div className={`${styles.add} ${styles.filters}`}>
      <select value={mode} aria-label="Research filter" onChange={(e) => setMode(e.target.value)}>
        <option value="keyword">Keyword</option><option value="author">Author</option><option value="subject">Subject</option>
      </select>
      <input id="research-term" maxLength={150} required value={term} onChange={(e) => setTerm(e.target.value)}
        placeholder={mode === "author" ? "Author name" : mode === "subject" ? name === "arXiv" ? "e.g. cs.AI" : "MeSH term" : "e.g. computer vision"} />
      <button className={`${reader.primaryAction} ${styles.primary}`} disabled={disabled || !term.trim()}>{token ? "Follow" : "Sign in to follow"}</button>
    </div>
  </form>;
}

function Discovery({ name, ...props }: Props & { name: FeedPlatform }) {
  const { token, initialUrl, onOpen, disabled } = props;
  const [value, setValue] = useState(initialUrl);
  const [directory, setDirectory] = useState<string[]>([]);
  const [listing, setListing] = useState<Listing>();
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState("");
  const [topic, setTopic] = useState("");
  const [site, setSite] = useState("");
  const [parentTopic, setParentTopic] = useState("");
  const active = useRef<AbortController | null>(null);
  const generic = name === "RSS" || name === "Atom";
  const wp = name === "WordPress";
  const address = platformAddress(name, value);
  const isTopic = wp && !!value.trim() && !value.includes(".") && !value.includes("/");
  const [, label, placeholder] = platforms[name];

  useEffect(() => {
    const controller = new AbortController();
    if (token && (wp || name === "Ghost")) {
      void feedRequest<{ topics?: string[]; publications?: string[] }>(token, "discover", "POST",
        { mode: wp ? "trending" : "ghost" }, controller.signal)
        .then((data) => { if (!controller.signal.aborted) setDirectory(data.topics ?? data.publications ?? []); })
        .catch(() => { /* Keep suggested topics and manual lookup available. */ });
    }
    return () => { controller.abort(); active.current?.abort(); };
  }, [name, token, wp]);

  function reset() {
    active.current?.abort();
    setError("");
    setListing(undefined);
    setFilter("");
    setLoading("");
    setSite("");
    setTopic("");
    setParentTopic("");
  }

  async function request(data: object, importing = false) {
    if (!token) return;
    active.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setLoading(importing ? "Opening article…" : "Finding posts…");
    setError("");
    try {
      if (importing) {
        const result = await feedRequest<{ post: Article; title: string; feed: string; text: string }>(token, "discover", "POST", data, signal);
        signal.throwIfAborted();
        const source = props.sources.find((s) => s.id === result.post.source) ?? {
          id: result.post.source, title: result.title, url: result.feed, folder: "", unread: 0,
          research: null, pending: false, error: null, checked: null,
        };
        await onOpen({ ...result.post, unread: false }, source, result.text, signal);
      } else {
        const result = await feedRequest<Listing>(token, "discover", "POST", data, signal);
        if (!signal.aborted) setListing(result);
      }
    } catch (e) {
      if (!signal.aborted) setError(e instanceof Error ? e.message : feedMessage(""));
    } finally {
      if (!signal.aborted) setLoading("");
    }
  }

  function browse(data: Browse, nested = false) {
    reset();
    if (nested) setParentTopic(topic || parentTopic);
    if (data.mode === "wordpress") {
      setTopic(data.topic ?? "");
      setSite(data.site ?? "");
      setFilter(data.search ?? "");
      setValue(data.topic ?? data.site ?? "");
    } else {
      setValue(data.url);
      if (name === "Medium" && data.url.startsWith("https://medium.com/feed/tag/")) {
        setTopic(data.url.slice("https://medium.com/feed/tag/".length));
      }
    }
    void request(data);
  }

  function chooseTopic(text: string) {
    const slug = text.trim().replace(/^#/, "").toLowerCase().replace(/\s+/g, "-");
    if (!/^[\p{L}\p{N}_-]{1,100}$/u.test(slug)) return setError(feedMessage("invalid_query"));
    if (wp) browse({ mode: "wordpress", topic: slug });
    else if (token) browse({ mode: "feed", url: `https://medium.com/feed/tag/${slug}` });
    else { reset(); setValue(`#${slug}`); }
  }

  function submit() {
    if (isTopic && token) return chooseTopic(value);
    if (!token && !value.trim()) return props.follow({ url: "" });
    if (!address) return setError(name === "Ghost" ? "Paste the full @name@domain.com handle or the publication’s web address." : feedMessage("invalid_url"));
    if (!token || generic) return props.follow({ url: address });
    if (wp && !/\/(category|author|tag|feed|atom|rss)(?:\/|$)|\.xml$/i.test(new URL(feedAddress(value) ?? address).pathname)) {
      return browse({ mode: "wordpress", site: address.replace(/\/feed\/$/, "") });
    }
    browse({ mode: "feed", url: address });
  }

  const suggestions = name === "Ghost" ? directory.filter((url) => url.toLowerCase().includes(value.trim().toLowerCase()))
    : wp && directory.length ? directory : topics;
  const showTopics = (wp && token) || name === "Medium";
  const followUrl = listing?.feed ?? (site ? `${site.replace(/\/$/, "")}/feed/` : address);
  const posts = listing?.posts.filter((post) => site || `${post.title} ${post.author ?? ""} ${post.publication ?? ""}`
    .toLowerCase().includes(filter.trim().toLowerCase()));
  const busy = !!loading || disabled;

  return <>
    <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <label htmlFor="feed-address">{wp && !token ? "Publication URL" : label}</label>
      <div className={styles.add}>
        <input id="feed-address" aria-describedby="feed-help" autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={2048}
          inputMode={generic ? "url" : "text"} placeholder={wp && !token ? "example.wordpress.com" : placeholder}
          disabled={disabled} value={value} onChange={(e) => { reset(); setValue(e.target.value); }} />
        {token && !generic && <button className={styles.secondary} disabled={!value.trim() || busy}>
          <ReaderIcon name="search" />{wp ? "Search" : "Preview"}
        </button>}
        {(!isTopic || !token) && (generic || !token || followUrl) &&
          <FollowButton {...props} disabled={busy || (!followUrl && !!value.trim())} url={followUrl ?? ""} />}
      </div>
      {address && address !== value.trim() && address !== `https://${value.trim()}` && !isTopic && (
        <div role="status" className={styles.preview}><strong>{name} {generic ? "address" : "RSS feed"}</strong>{address}</div>
      )}
    </form>
    <p id="feed-help">
      {!listing && sourceHelp[name]}
      {!token && wp && " Sign in to browse trending topics and search publications."}
      {name === "Ghost" && " Only participating publications allow imports."}
      {name === "Medium" && " Stories open on Medium unless cleared for import."}
    </p>
    {!listing && (showTopics || (name === "Ghost" && suggestions.length > 0)) && <div className={styles.suggestions}>
      <strong>{name === "Ghost" ? "Participating publications" : wp && directory.length ? "Trending topics" : "Browse topics"}</strong>
      <div>{suggestions.slice(0, 10).map((tag) => <button key={tag} disabled={busy} onClick={() => {
        if (name === "Ghost") browse({ mode: "feed", url: tag });
        else chooseTopic(tag);
      }}>{name === "Ghost" ? new URL(tag).hostname : tag.replaceAll("-", " ")}</button>)}</div>
    </div>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {loading && <p role="status">{loading}</p>}
    {listing && <section className={styles.listing} aria-label="Discovery results">
      <div className={styles.resultHeader}>
        <h3>{listing.title || (topic ? `#${topic}` : new URL(site).hostname)}</h3>
        {parentTopic && <button className={styles.textButton} disabled={busy} onClick={() => chooseTopic(parentTopic)}>
          <ReaderIcon name="back" /> #{parentTopic}
        </button>}
        <button className={styles.secondary} disabled={busy} onClick={() => { reset(); setValue(""); }}>Clear</button>
      </div>
      <form className={styles.add} onSubmit={(e) => {
        e.preventDefault();
        if (site) void request({ mode: "wordpress", site, search: filter.trim() });
      }}>
        <input type="search" aria-label={site ? "Search this publication" : "Filter posts"} maxLength={120}
          placeholder={site ? "Search this publication" : "Filter by title, author or publication"}
          value={filter} onChange={(e) => setFilter(e.target.value)} />
        {site && <button className={styles.secondary} disabled={busy}>Find posts</button>}
        {listing.authorSearch && <button className={styles.secondary} type="button" disabled={busy}
          onClick={() => void request({ mode: "wordpress-authors", site, search: filter.trim() })}>Find authors</button>}
      </form>
      {listing.authors?.map((author) => <div className={styles.resultHeader} key={author.feed}>
        <button className={styles.textButton} disabled={busy} onClick={() => browse({ mode: "feed", url: author.feed }, true)}>
          <ReaderIcon name="user" />{author.name}
        </button>
        <FollowButton {...props} disabled={busy} url={author.feed} />
      </div>)}
      {posts?.some((post) => post.postId || post.kind === "article") &&
        <small>Import only posts you have permission to save and narrate.</small>}
      {!posts?.length && !listing.authors?.length && !loading && <p>No matching {listing.authors ? "authors" : "posts"}. Try a different search.</p>}
      {posts?.map((post) => <article className={styles.story} key={post.id ?? post.url}>
        {post.site && <div className={styles.resultHeader}>
          <button className={styles.textButton} disabled={busy} onClick={() => browse({ mode: "wordpress", site: post.site }, true)}>
            {post.publication}
          </button>
          {topic && <FollowButton {...props} disabled={busy} url={`${post.site}/feed/`} label="Follow site" />}
        </div>}
        <strong>{post.title}</strong>
        <small>{post.author}</small>
        {post.excerpt && <p>{post.excerpt}</p>}
        <div className={styles.line}>
          {(post.postId || post.kind === "article") && <button disabled={busy} onClick={() => void request(
            post.postId ? { mode: "wordpress-import", site: post.site, siteId: post.siteId, postId: post.postId, url: post.url }
              : { mode: "feed", url: listing.feed, item: post.id }, true,
          )}><ReaderIcon name="book" /> Import</button>}
          {post.authorFeed && post.authorFeed !== listing.feed && <button disabled={busy} onClick={() => browse({ mode: "feed", url: post.authorFeed! }, true)}>More by {post.author}</button>}
          {post.categoryFeed && <button disabled={busy} onClick={() => browse({ mode: "feed", url: post.categoryFeed! }, true)}>{post.category}</button>}
          {post.url && <a target="_blank" rel="noreferrer" href={post.url}>Original ↗</a>}
        </div>
      </article>)}
    </section>}
  </>;
}

export function SourcePanel({ choice, back, ...props }: Props & { choice: SourceChoice; back: () => void }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) panel.current?.querySelector("input")?.focus();
    else panel.current?.querySelector("button")?.focus({ preventScroll: true });
  }, []);
  return <section className={styles.panel} ref={panel} aria-label={choice}>
    <div className={styles.panelHeader}>
      <SourceIcon name={choice} /><h3>{choice}</h3>
      <button className={styles.textButton} disabled={props.disabled} onClick={back}><ReaderIcon name="back" /> All sources</button>
    </div>
    {choice === "arXiv" || choice === "PubMed" ? (
      props.token ? <Research {...props} name={choice} /> :
        <><p>Sign in to follow new papers by author, keyword or subject.</p><FollowButton {...props} url="" /></>
    ) : <Discovery {...props} name={choice} />}
  </section>;
}
