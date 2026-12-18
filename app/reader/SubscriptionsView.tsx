"use client";

import { useEffect, useRef, useState } from "react";
import ReaderIcon from "./ReaderIcon";
import { allItems, directory, feedMessage, feedRequest, followed, knownFeeds, license, searchDirectory,
  type Article, type Filters, type Inbox, type Research, type Source, type Target } from "./subscriptions";
import reader from "./reader.module.css";
import styles from "./subscriptions.module.css";

type Tab = "Latest" | "Discover" | "Manage";
const categories = [...new Set(directory.map((p) => p.category))];
const date = (value: string) => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const sourceName = (source: Source) => source.research
  ? source.research.provider === "arxiv" ? "arXiv" : "PubMed"
  : new URL(source.url).hostname.replace(/^www\./, "");

function SourceEditor({ source, disabled, folders, save, remove, refresh }: {
  source: Source; disabled: boolean; folders: string[]; save: (label: string, folder: string) => void;
  remove: () => void; refresh: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(source.title);
  const [folder, setFolder] = useState(source.folder);
  return <article className={styles.row}>
    <div className={styles.grow}>
      <strong>{source.title}</strong>
      <small>{[sourceName(source), source.folder, `${source.unread} unread`].filter(Boolean).join(" · ")}</small>
      <small>{source.pending ? "Checking for updates…" : source.error ? feedMessage(source.error)
        : source.checked && `Last checked ${new Date(source.checked).toLocaleString()}`}</small>
    </div>
    <button disabled={disabled || source.pending} onClick={refresh}>Refresh</button>
    <button disabled={disabled} aria-expanded={editing} onClick={() => {
      setLabel(source.title); setFolder(source.folder); setEditing(!editing);
    }}>{editing ? "Cancel" : "Edit"}</button>
    {editing && <form className={styles.edit} onSubmit={(event) => {
      event.preventDefault(); save(label.trim(), folder.trim()); setEditing(false);
    }}>
      <label>Name<input required maxLength={500} value={label} onChange={(e) => setLabel(e.target.value)} /></label>
      <label>Folder<input maxLength={80} list={`folders-${source.id}`} placeholder="Choose or create a folder"
        value={folder} onChange={(e) => setFolder(e.target.value)} /></label>
      <datalist id={`folders-${source.id}`}>{folders.map((f) => <option key={f}>{f}</option>)}</datalist>
      <button className={styles.primary} disabled={disabled || !label.trim()}>Save</button>
      <button className={styles.danger} type="button" disabled={disabled}
        onClick={() => { if (window.confirm(`Unfollow ${source.title}? Articles already in your library will stay there.`)) remove(); }}>Unfollow</button>
    </form>}
  </article>;
}

export default function SubscriptionsView({ token, back, signIn, onOpen, filters, onFilters }: {
  token?: string; back: () => void; signIn: () => void; filters: Filters; onFilters: (value: Filters) => void;
  onOpen: (item: Article, source: Source, text: string, signal: AbortSignal) => Promise<void>;
}) {
  const [tab, setTab] = useState<Tab | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [mode, setMode] = useState<Research["mode"]>("keyword");
  const [data, setData] = useState<Inbox>();
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [revision, setRevision] = useState(0);
  const action = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const sources = data?.sources ?? [];
  const byId = new Map(sources.map((source) => [source.id, source]));
  const folders = [...new Set(sources.map((s) => s.folder).filter(Boolean))].sort();
  const pending = sources.some((s) => s.pending);
  const active = tab ?? (sources.length ? "Latest" : "Discover");
  const term = query.trim();
  const researchCategory = category === "arXiv" || category === "PubMed";
  const categoryCode = /^[a-z-]{2,15}\.[A-Z]{2}$/.test(term) || Object.values(data?.subjects ?? {}).includes(term);
  const address = /^https?:\/\//i.test(term) || (!categoryCode && !researchCategory &&
    /^(?:[\p{L}\d-]+\.)+[\p{L}]{2,}(?:[/?#]|$)/u.test(term));
  const matches = address ? knownFeeds(term) : searchDirectory(term, category);
  const reload = () => setRevision((r) => r + 1);

  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const inbox = await feedRequest<Inbox>(token!, "inbox", "POST", filters, signal);
        if (signal.aborted) return;
        if ((filters.source && !inbox.sources.some((s) => s.id === filters.source))
            || (filters.folder && !inbox.sources.some((s) => s.folder === filters.folder))) {
          onFilters(allItems); return;
        }
        if (!inbox.items.length && filters.page) { onFilters({ ...filters, page: filters.page - 1 }); return; }
        setData(inbox);
        const pending = inbox.sources.some((s) => s.pending);
        if (!pending) setNote((note) => note === "Checking for updates…" ? "Refresh complete." : note);
        timer = setTimeout(load, pending ? 4000 : 60000);
      } catch (e) {
        if (!signal.aborted) setError(e instanceof Error ? e.message : feedMessage(""));
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [token, revision, filters, onFilters]);

  async function run(key: string, work: (token: string, signal: AbortSignal) => Promise<string | void>) {
    if (!token) { signIn(); return; }
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(key); setError(""); setNote("");
    try {
      const message = await work(token, controller.signal);
      if (!controller.signal.aborted) { setNote(message || ""); reload(); }
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : feedMessage(""));
    } finally {
      action.current = null; setBusy("");
    }
  }

  function followButton(target: Target, label?: string) {
    const following = sources.some((s) => followed(s, target));
    const key = JSON.stringify(target);
    return <button className={styles.follow} disabled={!!busy || following} onClick={() => void run(key, async (auth, signal) => {
      const result = await feedRequest<{ added: boolean }>(auth, "follow", "POST", { ...target, label }, signal);
      onFilters(allItems);
      setTab("Latest");
      return result.added ? "Following. New posts will appear here automatically." : "You already follow this source.";
    })}>{following ? "Following" : busy === key ? "Adding…" : "Follow"}</button>;
  }

  function refresh(source?: string) {
    void run("refresh", async (auth, signal) => {
      const result = await feedRequest<{ queued: number }>(auth, "refresh", "POST", { source }, signal);
      return result.queued ? "Checking for updates…" : "Sources were checked recently or are waiting for the publisher.";
    });
  }

  function open(item: Article, source: Source) {
    void run("open", async (auth, signal) => {
      const { text } = await feedRequest<{ text: string }>(auth, `article/${source.id}/${item.id}`, "GET", undefined, signal);
      await onOpen(item, source, text, signal);
      if (item.unread) await feedRequest(auth, "read", "PUT", { id: item.id, source: source.id, read: true });
    });
  }

  function importFile(file: File) {
    void run("import", async (auth, signal) => {
      if (file.size > 2_000_000) throw new Error(feedMessage("request_too_large"));
      const result = await feedRequest<{ added: number; skipped: number }>(auth, "import", "POST", file, signal);
      onFilters(allItems);
      return `Added ${result.added} sources. Skipped ${result.skipped} duplicate or unsupported links.`;
    });
  }

  return <section className={styles.hub} aria-label="Subscriptions">
    <button className={reader.backFolder} onClick={back}><ReaderIcon name="back" /> Library</button>
    <div className={`${reader.workspaceHeading} ${styles.heading}`}>
      <div><h1>Subscriptions</h1><p>Follow writers, publications and research. We check for new posts every 45 minutes.</p></div>
      {sources.length > 0 && <button disabled={!!busy} onClick={() => refresh()}><ReaderIcon name="refresh" /> Refresh all</button>}
    </div>
    <nav className={styles.tabs} aria-label="Subscription views">
      {(["Latest", "Discover", "Manage"] as const).map((name) => <button key={name}
        aria-pressed={active === name} onClick={() => { setTab(name); setNote(""); setError(""); reload(); }}>
        {name}{name === "Latest" && sources.some((s) => s.unread) && <i aria-label="Unread articles" />}</button>)}
    </nav>
    {error && <p className={styles.error} role="alert">{error} <button onClick={() => { setError(""); reload(); }}>Retry loading</button></p>}
    {(note || busy) && <p role="status" className={styles.note}>{busy ? (busy === "open" ? "Opening article…" : "Updating…") : note}</p>}
    {!token && active !== "Discover" && <div className={styles.notice}>Sign in to follow sources and keep your reading in sync.<button onClick={signIn}>Sign in</button></div>}
    {token && !data && !error ? <p role="status">Loading subscriptions…</p> : active === "Discover" ? <>
      <label className={`${reader.librarySearch} ${styles.search}`}><ReaderIcon name="search" />
        <input type="search" aria-label="Find a source" maxLength={2048}
          placeholder={researchCategory ? `Search ${category} by topic or author` : "Search writers, topics or paste a link"}
          value={query} onChange={(e) => {
            setQuery(e.target.value);
            if (/^[a-z-]{2,15}\.[A-Z]{2}$/.test(e.target.value.trim())) setMode("subject");
          }} /></label>
      <div className={styles.chips}>{["", ...categories].map((c) =>
        <button key={c} aria-pressed={c === category} onClick={() => setCategory(c)}>{c || "All sources"}</button>)}</div>
      {address && !matches.length && <div className={styles.notice}><div className={styles.grow}><strong>{term}</strong>
        <small>We’ll look for public posts on this site. Avoid private or personalized links.</small></div>{followButton({ url: term })}</div>}
      <div className={styles.grid}>{matches.map((p) => <article className={styles.card} key={p.title}>
        <div className={styles.line}><span className={styles.mark} aria-hidden>{p.mark}</span>{followButton(p.target, p.title)}</div>
        <div><small>{p.category}</small><h2>{p.title}</h2><p>{p.description}</p></div>
      </article>)}</div>
      {!address && (researchCategory || (term && !category)) && <div className={styles.research}>
        <div className={styles.line}><strong>Follow research</strong>
          <select aria-label="Research search type" value={mode} onChange={(e) => setMode(e.target.value as Research["mode"])}>
            <option value="keyword">Keyword</option><option value="author">Author</option><option value="subject">Subject</option>
          </select></div>
        {!term && <small>Enter a {mode === "author" ? "researcher’s name" : mode === "subject" ? category === "PubMed" ? "MeSH heading" : "category code" : "keyword"} in the search box above.</small>}
        {mode === "subject" && category !== "PubMed" && !!data && <><small>For arXiv, enter a category code or choose a subject:</small>
          <select aria-label="Suggested arXiv subject" value="" onChange={(e) => setQuery(e.target.value)}>
            <option disabled value="">Choose an arXiv subject</option>
            {Object.entries(data?.subjects ?? {}).map(([name, code]) => <option key={code} value={name}>{name} · {code}</option>)}
          </select></>}
        {!!term && (["arxiv", "pubmed"] as const).map((provider) => {
          const name = provider === "arxiv" ? "arXiv" : "PubMed";
          const value = mode === "subject" && provider === "arxiv" ? data?.subjects[term] ?? term : term;
          return (!category || category === name) && <div key={name} className={styles.line}>
            <span className={styles.grow}>{name} · {mode} “{term}”</span>{followButton({ research: { provider, mode, term: value } })}</div>;
        })}
      </div>}
      {!matches.length && !address && !researchCategory && <p>No matching publications. Try another name or paste the writer’s website address.</p>}
    </> : active === "Manage" ? <>
      <div className={styles.notice}>
        <label><input type="checkbox" checked={data?.digest ?? false} disabled={!!busy || (!data?.digestAvailable && !data?.digest)}
          onChange={(e) => { const enabled = e.target.checked; void run("digest", async (auth, signal) => {
            await feedRequest(auth, "digest", "PUT", { enabled }, signal);
            return enabled ? "Daily digest enabled." : "Daily digest turned off.";
          }); }} /> Daily digest <small>{data?.digestAvailable ? "Email me new unread titles once a day." : "Email delivery is currently unavailable."}</small></label>
        <div className={styles.line}>
          <input ref={fileInput} type="file" hidden accept=".opml,.xml,text/x-opml" onChange={(event) => {
            const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) importFile(file);
          }} />
          <button disabled={!!busy} onClick={() => token ? fileInput.current?.click() : signIn()}>Import OPML</button>
          <button disabled={!!busy || !sources.length} onClick={() => void run("export", async (auth, signal) => {
            const blob = await feedRequest<Blob>(auth, "export", "GET", undefined, signal);
            const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "freereader.opml"; a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          })}>Export OPML</button>
        </div>
      </div>
      <h2>Following · {sources.length}</h2>
      {sources.map((s) => <SourceEditor source={s} key={s.id} disabled={!!busy} folders={folders} refresh={() => refresh(s.id)}
        save={(label, folder) => void run("edit", async (auth, signal) => {
          await feedRequest(auth, `sources/${s.id}`, "PUT", { label, folder }, signal); return "Source updated.";
        })} remove={() => void run("remove", async (auth, signal) => {
          await feedRequest(auth, `sources/${s.id}`, "DELETE", undefined, signal); return `Unfollowed ${s.title}.`;
        })} />)}
    </> : <>
      {!!sources.length && <div className={styles.filters}>
        <select aria-label="Filter by source or folder" value={filters.source || (filters.folder && `folder:${filters.folder}`)}
          onChange={(e) => { const value = e.target.value; onFilters({ ...allItems, unread: filters.unread,
            ...(value.startsWith("folder:") ? { folder: value.slice(7) } : { source: value }) }); }}>
          <option value="">All sources</option>
          {!!folders.length && <optgroup label="Folders">{folders.map((f) => <option key={f} value={`folder:${f}`}>{f}</option>)}</optgroup>}
          <optgroup label="Sources">{sources.map((s) => <option key={s.id} value={s.id}>{s.title} · {s.unread} unread</option>)}</optgroup>
        </select>
        <label><input type="checkbox" checked={filters.unread} onChange={(e) => onFilters({ ...filters, page: 0, unread: e.target.checked })} /> Unread only</label>
        <button className={styles.primary} onClick={() => setTab("Discover")}><ReaderIcon name="plus" /> Follow more</button>
      </div>}
      {sources.some((s) => s.error && !s.pending) && <div className={styles.notice}>Some sources couldn’t update.<button onClick={() => setTab("Manage")}>Review sources</button></div>}
      {!data?.items.length && <div className={reader.emptyLibrary}><h2>{pending ? "Looking for new posts…" : !sources.length
        ? "What would you like to listen to?" : filters.unread ? "You’re all caught up" : "No posts here yet"}</h2>
        <button onClick={() => setTab("Discover")}>Discover sources</button></div>}
      {data?.items.map((item) => {
        const source = byId.get(item.source);
        if (!source) return null;
        const rights = license(item.url);
        return <article key={item.id} className={styles.story} data-unread={item.unread}>
          <div className={styles.byline}>{item.unread && <i aria-label="Unread" />} {source.title} · {date(item.date)}
            {item.kind !== "article" && ` · ${item.kind}`}</div>
          <button className={styles.title} disabled={!!busy} onClick={() => open(item, source)}>{item.title}</button>
          {item.author && <small>{item.author}</small>}
          {item.excerpt && <p>{item.excerpt}</p>}
          <div className={styles.line}>
            <button disabled={!!busy} onClick={() => open(item, source)}><ReaderIcon name="book" /> Open in reader</button>
            <button disabled={!!busy} onClick={() => void run("mark", async (auth, signal) => {
              await feedRequest(auth, "read", "PUT", { source: item.source, id: item.id, read: item.unread }, signal);
            })}>{item.unread ? "Mark read" : "Mark unread"}</button>
            {item.url && <a href={item.url} target="_blank" rel="noreferrer">Original ↗</a>}
            {rights && <a href={rights} target="_blank" rel="noreferrer">CC BY · reformatted</a>}
          </div>
        </article>;
      })}
      {(filters.page > 0 || data?.more) && <div className={styles.line}>
        <button disabled={!filters.page} onClick={() => onFilters({ ...filters, page: filters.page - 1 })}>Previous</button>
        Page {filters.page + 1}
        <button disabled={!data?.more} onClick={() => onFilters({ ...filters, page: filters.page + 1 })}>Next</button>
      </div>}
    </>}
    <p className={reader.rightsNotice}>Open a post to save it to your library. Narrate only material you have the <a href="/terms">rights to use</a>.
      {" "}Some publishers provide only summaries. PubMed data courtesy of the U.S. National Library of Medicine. Cached records may be out of date and abstracts may be copyrighted. <a href="https://www.ncbi.nlm.nih.gov/home/about/policies/">NCBI policies</a>.</p>
  </section>;
}
