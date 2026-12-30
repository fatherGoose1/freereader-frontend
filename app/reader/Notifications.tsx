"use client";

import { useEffect, useRef, useState } from "react";
import ReaderIcon from "./ReaderIcon";
import { openFeedArticle, type OpenArticle } from "./subscriptions";
import type { LibraryBook } from "./types";
import type { useNotifications } from "./useNotifications";
import reader from "./reader.module.css";
import styles from "./notifications.module.css";

export function NotificationButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button type="button" className={styles.bell} aria-haspopup="dialog" title="Notifications"
      aria-label={count ? `Notifications, ${count} unseen` : "Notifications"} onClick={onClick}>
      <ReaderIcon name="bell" />
      {count > 0 && <span aria-hidden="true">{count}</span>}
    </button>
  );
}

export function NotificationsDialog({ notifications, token, openArticle, openBook, onClose, subscriptions }: {
  notifications: ReturnType<typeof useNotifications>;
  token: string;
  openArticle: OpenArticle;
  openBook: (book: LibraryBook) => Promise<void>;
  onClose: () => void;
  subscriptions: () => void;
}) {
  const { notices, count, loading, error, refresh, markAllSeen } = notifications;
  const [opening, setOpening] = useState("");
  const [message, setMessage] = useState("");
  const action = useRef<AbortController | null>(null);
  useEffect(() => {
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = previous;
      action.current?.abort();
    };
  }, []);

  async function open(notice: typeof notices[number]) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setMessage("");
    setOpening(notice.id);
    try {
      if ("book" in notice) await openBook(notice.book);
      else await openFeedArticle(token, notice.article, notice.source, controller.signal, openArticle);
    } catch {
      if (!controller.signal.aborted) setMessage("Couldn’t open this document. Please try again.");
    } finally {
      action.current = null;
      if (!controller.signal.aborted) setOpening("");
    }
  }

  return (
    <div className={reader.modalBackdrop} onMouseDown={onClose}>
      <section role="dialog" aria-label="Notifications" aria-modal="true" className={`${reader.modal} ${styles.dialog}`}
        onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <h2>Notifications</h2>
          <button aria-label="Close notifications" onClick={onClose}><ReaderIcon name="close" /></button>
        </header>
        {(loading || notices.length > 0) && <div className={styles.actions}>
          <span aria-live="polite">{count ? `${count} unseen` : loading ? "Checking feeds…" : "No unseen notifications"}</span>
          {count > 0 && <button onClick={markAllSeen}>Mark all as seen</button>}
        </div>}
        {error && <p role="status">Couldn’t check feeds. <button onClick={refresh}>Retry</button></p>}
        {message && <p role="alert">{message}</p>}
        {!notices.length && !loading && !error && (
          <div className={styles.empty}>
            <ReaderIcon name="bell" />
            <strong>You’re all caught up</strong>
            <p>New posts from your subscriptions and files from watched folders will appear here.</p>
          </div>
        )}
        <div className={styles.list}>
          {notices.map((notice) => (
            <button key={notice.id} className={styles.item} data-unseen={notice.unseen}
              disabled={!!opening} onClick={() => void open(notice)}>
              <ReaderIcon name={"article" in notice ? "subscriptions" : "folder"} />
              <span>
                <small>{notice.label} · {new Date(notice.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</small>
                <strong>{opening === notice.id ? "Opening…" : notice.title}{"article" in notice && notice.article.kind === "link" && " ↗"}</strong>
              </span>
              {notice.unseen && <i aria-label="Unseen" />}
            </button>
          ))}
        </div>
        <footer><button onClick={subscriptions}>View subscriptions <ReaderIcon name="arrow" /></button></footer>
      </section>
    </div>
  );
}
