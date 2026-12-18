"use client";

import { useEffect, useMemo, useState } from "react";
import { DRIVE_SOURCE } from "./driveLibrary";
import { fileTypeHint } from "./importFormats";
import { browseLmsDrive, fetchLmsTree, LmsError, type LmsConnection, type LmsDriveBrowseItem, type LmsFile } from "./lms";
import type { LibraryBook } from "./types";
import ReaderIcon from "./ReaderIcon";
import reader from "./reader.module.css";
import styles from "./drivePicker.module.css";

export function DriveLogo() {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 32 28">
    <path fill="#0F9D58" d="M10.6 0H21L5.3 27.4 0 18.3Z" />
    <path fill="#F4B400" d="M21 0H10.6l10.6 18.3H32Z" />
    <path fill="#4285F4" d="M10.6 18.3H32l-5.3 9.1H5.3Z" />
    <path fill="#1967D2" d="M0 18.3h10.6l-5.3 9.1Z" />
    <path fill="#DB4437" d="M21.2 18.3H32l-5.3 9.1Z" />
    <path fill="#188038" d="M10.6 0H21l-5.2 9.1Z" />
  </svg>;
}

export function FileCount({ count }: { count?: number | null }) {
  if (count == null) return null;
  const label = `${count.toLocaleString()} ${count === 1 ? "file" : "files"} including subfolders`;
  return <span className={styles.count} title={label} aria-label={label}>{count.toLocaleString()}</span>;
}

const fileStyles = {
  pdf: ["PDF", "#cf4148"], docx: ["DOCX", "#285bc0"], epub: ["EPUB", "#7650b6"],
  md: ["MD", "#465b78"], txt: ["TXT", "#477087"], html: ["HTML", "#bd5722"],
  unknown: ["FILE", "#52657c"], document: ["DOC", "#316dde"],
  spreadsheet: ["XLS", "#168056"], presentation: ["SLIDE", "#ad6506"], drawing: ["DRAW", "#be3e66"],
} as const;

export function DriveIcon({ item }: { item: LmsDriveBrowseItem }) {
  if (item.kind === "folder") return <svg width="32" height="34" viewBox="0 0 32 34" aria-hidden="true">
    <path fill="#5185dc" d="M1 9a3 3 0 0 1 3-3h9l3.5 4H28a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3Z" />
    <rect x="1" y="12" width="30" height="16" rx="3" fill="#8cb6f6" />
  </svg>;
  const googleType = item.sourceMimeType?.match(/^application\/vnd\.google-apps\.(document|spreadsheet|presentation|drawing)$/)?.[1];
  const kind = googleType ?? fileTypeHint(item.name, item.mimeType);
  const [label, color] = fileStyles[kind as keyof typeof fileStyles];
  return <svg width="32" height="36" viewBox="0 0 32 36" aria-hidden="true" style={{ color }}>
    <path fill="currentColor" opacity=".12" d="M6 1h13l9 9v23H6Z" />
    <path stroke="currentColor" strokeLinejoin="round" fill="none" d="M6 1h13l9 9v23H6Z M19 1v9h9 M10 12h5 M10 16h12" />
    <rect y="19" width="30" height="12" rx="3" fill="currentColor" />
    <text x="15" y="27.7" fill="white" fontSize="8" fontWeight="750" textAnchor="middle">{label}</text>
  </svg>;
}

type Props = {
  token?: string; connection?: LmsConnection; available: boolean; loading: boolean; busy: boolean;
  importing: string | null; completed: Set<string>; books: LibraryBook[]; error: string; note: string;
  onClose: () => void; onConnect: () => void; onDisconnect: () => void; onSync: () => void;
  onPickFiles: () => void;
  onImport: (id: string, kind: "folder" | "file") => void;
};

const root: LmsDriveBrowseItem = { id: "root", name: "My Drive", kind: "folder" };

export default function DrivePicker({ token, connection, available, loading, busy, importing, completed, books,
  error, note, onClose, onConnect, onDisconnect, onSync, onPickFiles, onImport }: Props) {
  const [path, setPath] = useState([root]);
  const [items, setItems] = useState<LmsDriveBrowseItem[] | null>(null);
  const [browseError, setBrowseError] = useState("");
  const [attempt, retry] = useState(0);
  const [driveMeta, setDriveMeta] = useState(new Map<string, LmsFile>());
  const folder = path[path.length - 1];
  const connected = !!token && connection?.status === "connected";
  const fileScope = connection?.scopeMode === "file";
  const watchedIds = connection?.watchedFileIds ?? [];
  const imported = useMemo(() => new Map(books.flatMap((book) => book.sourceIdentifier?.startsWith(DRIVE_SOURCE)
    ? [[book.sourceIdentifier.slice(DRIVE_SOURCE.length), book] as const] : [])), [books]);
  useEffect(() => {
    if (!connected || !token || fileScope) return;
    const controller = new AbortController();
    setItems(null);
    setBrowseError("");
    void browseLmsDrive(token, folder.id, controller.signal).then((listing) => {
      if (!controller.signal.aborted) setItems(listing.items);
    }).catch((cause) => {
      if (!controller.signal.aborted) setBrowseError(cause instanceof LmsError && cause.code === "reconnect_required"
        ? "Reconnect Google Drive to continue." : "Couldn’t open this folder.");
    });
    return () => controller.abort();
  }, [connected, token, fileScope, folder.id, attempt]);
  useEffect(() => {
    if (!connected || !token || !fileScope || !watchedIds.length) {
      setDriveMeta(new Map());
      return;
    }
    const controller = new AbortController();
    void fetchLmsTree(token, "google_drive", controller.signal).then((tree) => {
      if (!controller.signal.aborted) setDriveMeta(new Map(tree.files.map((file) => [file.downloadId, file])));
    }).catch(() => { /* Imported library titles remain available if metadata fails. */ });
    return () => controller.abort();
  }, [connected, token, fileScope, watchedIds.join(",")]);

  function action(item: LmsDriveBrowseItem) {
    const book = imported.get(item.id);
    const pending = importing === item.id;
    const saved = item.kind === "folder" ? connection?.watchFolderId === item.id
      : (!!book || completed.has(item.id))
        && (!book || !item.updatedAt || Date.parse(item.updatedAt) <= Date.parse(book.driveModifiedAt ?? book.createdAt));
    const text = item.kind === "folder" ? "Import folder" : book ? "Update" : "Import";
    const label = `${pending ? "Importing" : saved ? "Imported" : text} ${item.name}`;
    return <button type="button" className={styles.import} data-done={saved && !pending} aria-busy={pending}
      disabled={busy || saved || !available} aria-label={label} title={label} onClick={() => onImport(item.id, item.kind)}>
      {pending ? <span className={reader.addSpinner} /> : saved ? <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <path d="m4 10 4 4 8-9" stroke="currentColor" fill="none" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      </svg> : text}
    </button>;
  }

  return <div className={`${reader.modalBackdrop} ${styles.overlay}`} onMouseDown={onClose}>
    <div className={`${reader.modal} ${styles.dialog} ph-no-capture ph-mask`} role="dialog" aria-modal="true" aria-label="Google Drive"
      onMouseDown={(event) => event.stopPropagation()}>
      <header className={styles.header}>
        <DriveLogo />
        <div><h2>Google Drive</h2>{connection?.accountLabel && <span>{connection.accountLabel}</span>}</div>
        <button type="button" aria-label="Close Google Drive" className={styles.close} onClick={onClose}><ReaderIcon name="close" /></button>
      </header>
      {!connected && <p>{connection ? "Reconnect Google Drive to continue." : "Connect Google Drive to bring files into FreeReader. You choose which files FreeReader can access."}</p>}
      {error && <p role="alert">{error}</p>}
      {note && !error && <p role="status">{note}</p>}
      {connected && fileScope && <>
        <p className={styles.fileIntro}>Choose files from Google Drive. You can open folders to find files; Google only shares the files you select with FreeReader. Selected files update automatically when they change in Drive.</p>
        <div className={styles.list} aria-label="Selected Google Drive files" aria-live="polite">
          {!watchedIds.length
            ? <div className={styles.empty}>No files selected yet. Choose files from Google Drive to add them to your library.</div>
            : watchedIds.map((id) => {
              const book = imported.get(id);
              const meta = driveMeta.get(id);
              const name = book?.sourceName ?? meta?.name ?? "Google Drive file";
              return <div key={id} className={styles.row}>
                <DriveIcon item={{ id, name, kind: "file", mimeType: meta?.mimeType }} />
                <span className={styles.name}>
                  <span title={name}>{name}</span>
                  {book ? <span className={styles.synced}>Synced</span>
                    : <span className={styles.pending}>{busy ? "Importing…" : "Not imported"}</span>}
                </span>
              </div>;
            })}
        </div>
      </>}
      {connected && !fileScope && <>
        <div className={styles.toolbar}>
          <nav className={styles.path} aria-label="Drive folder path">
            {path.map((part, index) => <span key={part.id}>
              {index > 0 && <span aria-hidden="true">/</span>}
              {index === path.length - 1 ? <strong aria-current="page" title={part.name}>{part.name}</strong>
                : <button type="button" title={part.name} onClick={() => setPath(path.slice(0, index + 1))}>{part.name}</button>}
            </span>)}
            <FileCount count={folder.fileCount} />
          </nav>
          {folder.id !== "root" && items && action(folder)}
        </div>
        <div className={styles.list} key={folder.id} aria-label="Drive items" aria-live="polite">
          {browseError ? <div className={styles.empty}>{browseError} <button type="button" onClick={() => retry(attempt + 1)}>Retry</button></div>
            : !items ? <div className={styles.empty} role="status"><span className={reader.addSpinner} /> Loading…</div>
              : !items.length ? <div className={styles.empty}>No supported files or folders</div>
              : items.map((item) => item.kind === "folder" ?
                <button key={item.id} type="button" className={styles.row} onClick={() => { setItems(null); setPath([...path, item]); }}>
                  <DriveIcon item={item} />
                  <span className={styles.name}><span title={item.name}>{item.name}</span><FileCount count={item.fileCount} /></span>
                  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="m7 5 5 5-5 5" fill="none" stroke="#687795" strokeWidth="1.8" strokeLinecap="round" /></svg>
                </button>
                : <div key={item.id} className={styles.row}>
                  <DriveIcon item={item} /><span className={styles.name}><span title={item.name}>{item.name}</span></span>{action(item)}
                </div>)}
        </div>
      </>}
      <footer className={styles.footer}>
        {connection && <button type="button" disabled={busy} onClick={onDisconnect}>Disconnect</button>}
        {connected && (connection.watchFolderId || !!connection.watchedFileIds?.length) &&
          <button type="button" disabled={busy || !available} onClick={onSync}>Sync now</button>}
        {loading ? <span role="status">Loading…</span> : connected
          ? <>
            <button type="button" onClick={onClose}>Done</button>
            {fileScope && <button type="button" className={styles.primary} disabled={busy || !available}
              onClick={onPickFiles}>{busy ? "Opening…" : watchedIds.length ? "Add more files" : "Choose files"}</button>}
          </>
          : <button type="button" className={styles.primary} disabled={busy || (!!token && !available)} onClick={onConnect}>
            {!token ? "Sign in" : !available ? "Drive unavailable" : busy ? "Opening…" : connection ? "Reconnect" : "Connect Google Drive"}
          </button>}
      </footer>
    </div>
  </div>;
}
