"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cloudProviderForSourceIdentifier } from "./driveLibrary";
import { LMS_LABELS } from "./lms";
import { allItems, feedFolder, feedRequest, type Article, type Inbox, type Source } from "./subscriptions";
import type { LibraryBook } from "./types";

type Notice = { id: string; title: string; label: string; date: string; unseen: boolean } & (
  | { book: LibraryBook }
  | { article: Article; source: Source }
);

// Store only identifiers. Resolve titles from the current account's live data,
// so removed documents and unfollowed feeds disappear without a second cleanup.
type History = { cloud: string[]; seen: string[]; sources: string[] };
const empty: History = { cloud: [], seen: [], sources: [] };

function readHistory(key: string): History {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(value?.cloud) && Array.isArray(value.seen) && Array.isArray(value.sources)) return value;
  } catch { /* Storage may be unavailable. */ }
  return empty;
}

function prepend(ids: string[], previous: string[], limit: number) {
  return [...new Set([...ids, ...previous])].slice(0, limit);
}

export function useNotifications(owner: string | undefined, token: string | undefined, books: LibraryBook[], viewingFeeds: boolean) {
  const key = owner ? `freereader:notifications:v1:${owner}` : "";
  const [history, setHistory] = useState(empty);
  const current = useRef({ key, history: empty });
  const [inbox, setInbox] = useState<Inbox>();
  const [feedFolders, setFeedFolders] = useState(new Map<string, { folder: Awaited<ReturnType<typeof feedFolder>>; source: Source }>());
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);

  useLayoutEffect(() => {
    setInbox(undefined);
    setFeedFolders(new Map());
    setError(false);
    function load() {
      current.current = { key, history: key ? readHistory(key) : empty };
      setHistory(current.current.history);
    }
    load();
    if (!key) return;
    const changed = (event: StorageEvent) => { if (event.key === key || !event.key) load(); };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [key]);

  const record = useCallback((changes: Partial<History>) => {
    if (!key || key !== current.current.key) return;
    const previous = current.current.history;
    const cloud = changes.cloud ? prepend(changes.cloud, previous.cloud, 30) : previous.cloud;
    // A busy feed should never push a still-listed file out of the seen history.
    const seenFiles = cloud.filter((id) => previous.seen.includes(id));
    const next = {
      cloud,
      seen: changes.seen ? prepend([...seenFiles, ...changes.seen], previous.seen, 300) : previous.seen,
      sources: changes.sources ?? previous.sources,
    };
    current.current.history = next;
    setHistory(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep session state. */ }
  }, [key]);

  useEffect(() => {
    // The subscriptions dialog polls its own filtered inbox. Refresh the
    // unfiltered view when it closes, including after a follow or unfollow.
    if (!owner || !key || !token || viewingFeeds) return;
    const controller = new AbortController();
    const { signal } = controller;
    let loading = false;
    let queued = false;
    const check = async () => {
      if (document.hidden || signal.aborted) return;
      // Returning to the tab during an inbox request can signal newer posts.
      if (loading) { queued = true; return; }
      loading = true;
      try {
        // The latest page includes read entries so reading one never promotes
        // an older unread post to a new notification.
        const data = await feedRequest<Inbox>(token, "inbox", "POST", allItems, signal);
        if (signal.aborted || current.current.key !== key) return;
        if (!Array.isArray(data.sources) || !Array.isArray(data.items)) throw new Error("Invalid feed inbox");
        const roots = await Promise.all(data.sources.map(async (source) => {
          const folder = await feedFolder(owner, source);
          return [folder.id, { folder, source }] as const;
        }));
        if (signal.aborted || current.current.key !== key) return;
        setFeedFolders(new Map(roots));
        // Establish a baseline per subscription without marking its backlog read.
        // A new feed can be listed before the server finishes its first fetch.
        const previous = current.current.history;
        const known = new Set(previous.sources);
        const sources = data.sources.filter((s) => known.has(s.id) || s.checked || (!s.pending && !s.error))
          .map((s) => s.id);
        const seen = data.items.filter((item) => !known.has(item.source) || !item.unread)
          .map((item) => `feed:${item.id}`).filter((id) => !previous.seen.includes(id));
        if (seen.length || sources.length !== known.size || sources.some((id) => !known.has(id))) {
          record({ sources, seen });
        }
        setInbox(data);
        setError(false);
      } catch {
        if (!signal.aborted && current.current.key === key) setError(true);
      } finally {
        loading = false;
        if (queued) { queued = false; void check(); }
      }
    };
    void check();
    const timer = window.setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, [owner, key, token, viewingFeeds, revision, record]);

  const notices = useMemo(() => {
    const items: Notice[] = [];
    if (!owner) return items;
    const seen = new Set(history.seen);
    const sources = new Map(inbox?.sources.map((source) => [source.id, source]));
    for (const article of inbox?.items ?? []) {
      const source = sources.get(article.source);
      if (!source) continue;
      const id = `feed:${article.id}`;
      items.push({ id, title: article.title, date: article.date, label: source.title,
        unseen: article.unread && !seen.has(id), article, source });
    }
    const cloud = new Set(history.cloud);
    for (const book of books) {
      if (book.driveOwnerId !== owner || !cloud.has(book.id)) continue;
      const provider = cloudProviderForSourceIdentifier(book.sourceIdentifier);
      if (!provider) continue;
      items.push({ id: book.id, title: book.title, date: book.createdAt, label: LMS_LABELS[provider],
        unseen: !seen.has(book.id), book });
    }
    return items.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }, [owner, books, history, inbox]);
  const unseen = notices.filter((notice) => notice.unseen);
  return {
    notices, feedFolders, count: unseen.length, error, loading: !inbox && !error,
    refresh: () => setRevision((value) => value + 1),
    imported: (ids: string[]) => { if (ids.length) record({ cloud: ids.slice(-30).reverse() }); },
    opened: (book: LibraryBook) => {
      if (book.driveOwnerId !== owner) return;
      if (book.sourceIdentifier?.startsWith("feed:")) record({ seen: [book.sourceIdentifier] });
      else if (current.current.history.cloud.includes(book.id)) record({ seen: [book.id] });
    },
    markAllSeen: () => record({ seen: unseen.map((notice) => notice.id) }),
  };
}
