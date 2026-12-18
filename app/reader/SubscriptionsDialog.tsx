"use client";

import { useEffect, useRef, useState } from "react";
import ReaderIcon from "./ReaderIcon";
import {
  allItems,
  feedAddress,
  feedMessage,
  feedRequest,
  license,
  searchSources,
  type Article,
  type Filters,
  type Inbox,
  type Source,
} from "./subscriptions";
import reader from "./reader.module.css";
import styles from "./subscriptions.module.css";

const platforms = ["Substack", "Medium", "WordPress", "arXiv"];
const date = (value: string) => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const sourceName = (source: Source) =>
  source.research ? (source.research.provider === "arxiv" ? "arXiv" : "PubMed") : new URL(source.url).hostname.replace(/^www\./, "");

function SourceEditor({
  source,
  disabled,
  folders,
  save,
  remove,
  refresh,
  view,
}: {
  source: Source;
  disabled: boolean;
  folders: string[];
  save: (label: string, folder: string) => void;
  remove: () => void;
  refresh: () => void;
  view: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(source.title);
  const [folder, setFolder] = useState(source.folder);
  return (
    <article className={styles.row}>
      <div className={styles.grow}>
        <button className={styles.title} onClick={view}>
          {source.title}
        </button>
        <small>{[sourceName(source), source.folder, `${source.unread} unread`].filter(Boolean).join(" · ")}</small>
        <small>
          {source.pending
            ? "Checking for updates…"
            : source.error
              ? feedMessage(source.error)
              : source.checked && `Last checked ${new Date(source.checked).toLocaleString()}`}
        </small>
      </div>
      <button disabled={disabled || source.pending} onClick={refresh}>
        Refresh
      </button>
      <button
        disabled={disabled}
        aria-expanded={editing}
        onClick={() => {
          setLabel(source.title);
          setFolder(source.folder);
          setEditing(!editing);
        }}
      >
        {editing ? "Cancel" : "Edit"}
      </button>
      {editing && (
        <form
          className={styles.edit}
          onSubmit={(event) => {
            event.preventDefault();
            save(label.trim(), folder.trim());
            setEditing(false);
          }}
        >
          <label>
            Name
            <input required maxLength={500} value={label} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <label>
            Folder
            <input
              maxLength={80}
              list={`folders-${source.id}`}
              placeholder="Choose or create a folder"
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
            />
          </label>
          <datalist id={`folders-${source.id}`}>
            {folders.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </datalist>
          <button className={styles.primary} disabled={disabled || !label.trim()}>
            Save
          </button>
          <button
            className={styles.danger}
            type="button"
            disabled={disabled}
            onClick={() => {
              if (window.confirm(`Unfollow ${source.title}? Articles already in your library will stay there.`)) remove();
            }}
          >
            Unfollow
          </button>
        </form>
      )}
    </article>
  );
}

export default function SubscriptionsDialog({
  token,
  onClose,
  signIn,
  hidden,
  onOpen,
  filters,
  onFilters,
  initialUrl,
}: {
  token?: string;
  onClose: () => void;
  signIn: (address: string) => void;
  hidden: boolean;
  initialUrl: string;
  filters: Filters;
  onFilters: (value: Filters) => void;
  onOpen: (item: Article, source: Source, text: string, signal: AbortSignal) => Promise<void>;
}) {
  const [managing, setManaging] = useState(false);
  const [url, setUrl] = useState(initialUrl);
  const address = feedAddress(url);
  const showPreview = address && address !== url.trim() && address !== `https://${url.trim()}`;
  const [query, setQuery] = useState("");
  const [data, setData] = useState<Inbox>();
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [revision, setRevision] = useState(0);
  const action = useRef<AbortController | null>(null);
  const feedInput = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const sources = data?.sources ?? [];
  const byId = new Map(sources.map((source) => [source.id, source]));
  const folders = [...new Set(sources.map((s) => s.folder).filter(Boolean))].sort();
  const pending = sources.some((s) => s.pending);
  const matches = searchSources(sources, query);
  const showPubMedCredit = sources.some(
    (s) => s.research?.provider === "pubmed" || new URL(s.url).hostname === "pubmed.ncbi.nlm.nih.gov",
  );
  const reload = () => setRevision((r) => r + 1);

  useEffect(() => {
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = previous;
      action.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!hidden && window.matchMedia("(pointer: fine)").matches) feedInput.current?.focus();
  }, [hidden]);
  useEffect(() => {
    results.current?.scrollTo(0, 0);
    body.current?.scrollTo(0, 0);
  }, [filters, managing, query]);
  useEffect(() => {
    if (!token) return;
    setLoadError("");
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const inbox = await feedRequest<Inbox>(token!, "inbox", "POST", filters, signal);
        if (signal.aborted) return;
        if (
          (filters.source && !inbox.sources.some((s) => s.id === filters.source)) ||
          (filters.folder && !inbox.sources.some((s) => s.folder === filters.folder))
        ) {
          onFilters(allItems);
          return;
        }
        if (!inbox.items.length && filters.page) {
          onFilters({ ...filters, page: filters.page - 1 });
          return;
        }
        setData(inbox);
        const pending = inbox.sources.some((s) => s.pending);
        if (!pending) setNote((note) => (note === "Checking for updates…" ? "Refresh complete." : note));
        timer = setTimeout(load, pending ? 4000 : 60000);
      } catch (e) {
        if (!signal.aborted) setLoadError(e instanceof Error ? e.message : feedMessage(""));
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [token, revision, filters, onFilters]);

  async function run(key: string, work: (token: string, signal: AbortSignal) => Promise<string | void>) {
    if (!token) return;
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(key);
    setError("");
    setNote("");
    try {
      const message = await work(token, controller.signal);
      if (!controller.signal.aborted) {
        setNote(message || "");
        reload();
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : feedMessage(""));
    } finally {
      action.current = null;
      setBusy("");
    }
  }

  function follow() {
    if (!token && !url.trim()) {
      signIn("");
      return;
    }
    if (!address) {
      setError(feedMessage("invalid_url"));
      setNote("");
      feedInput.current?.focus();
      return;
    }
    if (!token) {
      signIn(address);
      return;
    }
    void run("follow", async (auth, signal) => {
      const result = await feedRequest<{ added: boolean }>(auth, "follow", "POST", { url: address }, signal);
      if (signal.aborted) return;
      setUrl("");
      setQuery("");
      setManaging(false);
      onFilters(allItems);
      results.current?.scrollTo(0, 0);
      return result.added ? "Feed added." : "You already follow this feed.";
    });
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

  function switchView(manage: boolean) {
    setManaging(manage);
    setNote("");
    setError("");
  }

  if (hidden) return null;
  return (
    <div className={`${reader.modalBackdrop} ${styles.backdrop}`} onMouseDown={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="subscriptions-title"
        className={`${reader.modal} ${styles.hub}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className={styles.header}>
          <span className={styles.icon}>
            <ReaderIcon name="subscriptions" />
          </span>
          <h2 id="subscriptions-title">Subscriptions</h2>
          <button className={styles.close} aria-label="Close subscriptions" onClick={onClose}>
            <ReaderIcon name="close" />
          </button>
        </header>
        <div className={styles.body} ref={body}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              follow();
            }}
          >
            <label htmlFor="feed-address">RSS, Atom, or Substack URL</label>
            <div className={styles.add}>
              <input
                id="feed-address"
                ref={feedInput}
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                maxLength={2048}
                placeholder="Paste a feed or Substack profile link"
                aria-describedby="feed-preview"
                value={url}
                disabled={!!busy}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setNote("");
                  setError("");
                }}
              />
              <button className={`${reader.primaryAction} ${styles.primary}`} disabled={!!busy || (!!token && !url.trim())}>
                {token && <ReaderIcon name="plus" />}
                {!token ? "Sign in to follow" : busy === "follow" ? "Adding…" : "Follow"}
              </button>
            </div>
            <div id="feed-preview" role="status" className={styles.preview}>
              {showPreview && <><strong>Substack RSS feed</strong> {address}</>}
            </div>
            {!showPreview && (!token || data?.sources.length === 0) && (
              <div className={styles.examples}>
                <span>Examples</span>
                {platforms.map((name) => (
                  <span key={name}>{name}</span>
                ))}
              </div>
            )}
          </form>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          {loadError && (
            <p className={styles.error} role="alert">
              {loadError} <button onClick={reload}>Retry</button>
            </p>
          )}
          {token && !data && !loadError && <p role="status">Loading subscriptions…</p>}
          {(note || busy) && (
            <p role="status" className={styles.note}>
              {busy ? (busy === "open" ? "Opening article…" : "Updating…") : note}
            </p>
          )}
          {sources.length > 0 && (
            <>
              <nav className={styles.tabs} aria-label="Subscriptions">
                <button aria-pressed={!managing} onClick={() => switchView(false)}>
                  Latest{sources.some((s) => s.unread) && <i aria-label="Unread articles" />}
                </button>
                <button aria-pressed={managing} onClick={() => switchView(true)}>
                  Manage <span>{sources.length}</span>
                </button>
                <button className={styles.refresh} disabled={!!busy} onClick={() => refresh()}>
                  <ReaderIcon name="refresh" /> Refresh all
                </button>
              </nav>
              {managing ? (
                <div className={styles.filters}>
                  <label className={`${reader.librarySearch} ${styles.search}`}>
                    <ReaderIcon name="search" />
                    <input
                      type="search"
                      aria-label="Search your feeds"
                      placeholder="Search your feeds"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                  </label>
                  <button
                    disabled={!!busy}
                    onClick={() =>
                      void run("export", async (auth, signal) => {
                        const blob = await feedRequest<Blob>(auth, "export", "GET", undefined, signal);
                        const a = document.createElement("a");
                        a.href = URL.createObjectURL(blob);
                        a.download = "freereader.opml";
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                      })
                    }
                  >
                    Export OPML
                  </button>
                </div>
              ) : (
                <div className={styles.filters}>
                  <select
                    aria-label="Filter by source or folder"
                    value={filters.source || (filters.folder && `folder:${filters.folder}`)}
                    onChange={(e) => {
                      const value = e.target.value;
                      onFilters({
                        ...allItems,
                        unread: filters.unread,
                        ...(value.startsWith("folder:") ? { folder: value.slice(7) } : { source: value }),
                      });
                    }}
                  >
                    <option value="">All sources</option>
                    {!!folders.length && (
                      <optgroup label="Folders">
                        {folders.map((f) => (
                          <option key={f} value={`folder:${f}`}>
                            {f}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Sources">
                      {sources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} · {s.unread} unread
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <label>
                    <input
                      type="checkbox"
                      checked={filters.unread}
                      onChange={(e) => onFilters({ ...filters, page: 0, unread: e.target.checked })}
                    />{" "}
                    Unread only
                  </label>
                </div>
              )}
              <div className={styles.results} ref={results}>
                {managing ? (
                  <>
                    {!matches.length && <p>No feeds match your search.</p>}
                    {matches.map((s) => (
                      <SourceEditor
                        source={s}
                        key={s.id}
                        disabled={!!busy}
                        folders={folders}
                        refresh={() => refresh(s.id)}
                        view={() => {
                          onFilters({ ...allItems, source: s.id });
                          switchView(false);
                        }}
                        save={(label, folder) =>
                          void run("edit", async (auth, signal) => {
                            await feedRequest(auth, `sources/${s.id}`, "PUT", { label, folder }, signal);
                            return "Feed updated.";
                          })
                        }
                        remove={() =>
                          void run("remove", async (auth, signal) => {
                            await feedRequest(auth, `sources/${s.id}`, "DELETE", undefined, signal);
                            return `Unfollowed ${s.title}.`;
                          })
                        }
                      />
                    ))}
                  </>
                ) : (
                  <>
                    {sources.some((s) => s.error && !s.pending) && (
                      <div className={styles.notice}>
                        Some feeds couldn’t update.<button onClick={() => switchView(true)}>Review feeds</button>
                      </div>
                    )}
                    {!data?.items.length && (
                      <p>{pending ? "Looking for new posts…" : filters.unread ? "You’re all caught up." : "No posts here yet."}</p>
                    )}
                    {data?.items.map((item) => {
                      const source = byId.get(item.source);
                      if (!source) return null;
                      const rights = license(item.url);
                      return (
                        <article key={item.id} className={styles.story} data-unread={item.unread}>
                          <div className={styles.byline}>
                            {item.unread && <i aria-label="Unread" />} {source.title} · {date(item.date)}
                            {item.kind !== "article" && ` · ${item.kind}`}
                          </div>
                          <button className={styles.title} disabled={!!busy} onClick={() => open(item, source)}>
                            {item.title}
                          </button>
                          {item.author && <small>{item.author}</small>}
                          {item.excerpt && <p>{item.excerpt}</p>}
                          <div className={styles.line}>
                            <button disabled={!!busy} onClick={() => open(item, source)}>
                              <ReaderIcon name="book" /> Open in reader
                            </button>
                            <button
                              disabled={!!busy}
                              onClick={() =>
                                void run("mark", async (auth, signal) => {
                                  await feedRequest(
                                    auth,
                                    "read",
                                    "PUT",
                                    { source: item.source, id: item.id, read: item.unread },
                                    signal,
                                  );
                                })
                              }
                            >
                              {item.unread ? "Mark read" : "Mark unread"}
                            </button>
                            {item.url && (
                              <a href={item.url} target="_blank" rel="noreferrer">
                                Original ↗
                              </a>
                            )}
                            {rights && (
                              <a href={rights} target="_blank" rel="noreferrer">
                                CC BY · reformatted
                              </a>
                            )}
                          </div>
                        </article>
                      );
                    })}
                    {(filters.page > 0 || data?.more) && (
                      <div className={styles.line}>
                        <button disabled={!filters.page} onClick={() => onFilters({ ...filters, page: filters.page - 1 })}>
                          Previous
                        </button>
                        Page {filters.page + 1}
                        <button disabled={!data?.more} onClick={() => onFilters({ ...filters, page: filters.page + 1 })}>
                          Next
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
          <footer className={styles.footer}>
            {sources.length ? (
              <>
                Open a post to save it to your library. Only narrate material you have the <a href="/terms">rights to use</a>.
              </>
            ) : (
              <>New posts appear here automatically. We check your feeds every 45 minutes.</>
            )}
            {showPubMedCredit && (
              <>
                {" "}
                PubMed data courtesy of the U.S. National Library of Medicine. Cached records may be out of date and abstracts may be
                copyrighted. <a href="https://www.ncbi.nlm.nih.gov/home/about/policies/">NCBI policies</a>.
              </>
            )}
          </footer>
        </div>
      </section>
    </div>
  );
}
