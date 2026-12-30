"use client";

import { useEffect, useRef, useState } from "react";
import { allItems, feedRequest, openFeedArticle, type Article, type Inbox, type OpenArticle, type Source } from "./subscriptions";
import ReaderIcon from "./ReaderIcon";
import styles from "./notifications.module.css";

// A subscription may have no posts on the combined notification page. Page
// through that source separately, fetching the actual text only on open.
export default function FeedFolderPosts({ source, token, saved, search, onOpen }: {
  source: Source;
  token: string;
  saved: Set<string | undefined>;
  search: string;
  onOpen: OpenArticle;
}) {
  const [page, setPage] = useState(0);
  const [inbox, setInbox] = useState<Inbox>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [opening, setOpening] = useState("");
  const [message, setMessage] = useState("");
  const action = useRef<AbortController | null>(null);
  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    void feedRequest<Inbox>(token, "inbox", "POST", { ...allItems, source: source.id, page }, signal)
      .then((data) => { if (!signal.aborted) setInbox(data); })
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [source, token, page, retry]);

  async function open(item: Article) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setMessage("");
    setOpening(item.id);
    try {
      await openFeedArticle(token, item, source, controller.signal, onOpen);
    } catch {
      if (!controller.signal.aborted) setMessage("Couldn’t open this post. Please try again.");
    } finally {
      action.current = null;
      if (!controller.signal.aborted) setOpening("");
    }
  }

  const items = inbox?.items.filter((item) => item.source === source.id && !saved.has(`feed:${item.id}`)
    && `${item.title} ${item.author ?? source.title}`.toLocaleLowerCase().includes(search));
  return (
    <section className={styles.feed} aria-label="From this feed">
      <h3>From this feed</h3>
      {failed && <p role="status">Couldn’t check this feed. <button onClick={() => setRetry(retry + 1)}>Retry</button></p>}
      {message && <p role="alert">{message}</p>}
      {!inbox && !failed && <p role="status">Checking feed…</p>}
      {!failed && !items?.length && inbox && <p>{source.pending ? "Checking for updates…" : search ? "No matching posts on this page." : "No more posts on this page."}</p>}
      {items?.map((item) => (
        <button key={item.id} className={styles.item} data-unseen={item.unread} disabled={!!opening} onClick={() => void open(item)}>
          <ReaderIcon name="subscriptions" />
          <span>
            <small>{item.author || source.title} · {new Date(item.date).toLocaleDateString()}</small>
            <strong>{opening === item.id ? "Opening…" : item.title}{item.kind === "link" && " ↗"}</strong>
          </span>
          {item.unread && <i aria-label="Unread" />}
        </button>
      ))}
      <div className={styles.actions}>
        {page > 0 && <button onClick={() => { setInbox(undefined); setPage(page - 1); }}>Newer posts</button>}
        {inbox?.more && <button onClick={() => { setInbox(undefined); setPage(page + 1); }}>Older posts</button>}
      </div>
    </section>
  );
}
