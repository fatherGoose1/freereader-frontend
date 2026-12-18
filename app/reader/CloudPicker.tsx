"use client";

import { useEffect, useMemo, useState } from "react";
import { loadDropboxChooser } from "./dropboxChooser";
import { CloudImportError } from "./cloudImport";
import { DriveIcon } from "./DrivePicker";
import { fetchLmsTree, lmsSourceIdentifier, type LmsConnection, type LmsFile, type LmsSelectedFile } from "./lms";
import type { LibraryBook } from "./types";
import ReaderIcon from "./ReaderIcon";
import reader from "./reader.module.css";
import styles from "./drivePicker.module.css";

export function DropboxLogo() {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
    <path fill="#0061FF" d="M6 1.807 0 5.629l6 3.822 6.001-3.822L6 1.807zm12 0-6 3.822 6 3.822 6-3.822-6-3.822zM0 13.274l6 3.822 6.001-3.822L6 9.452l-6 3.822zm18-3.822-6 3.822 6 3.822 6-3.822-6-3.822zM6 18.371l6.001 3.822 6-3.822-6-3.822L6 18.371z" />
  </svg>;
}

export function OneDriveLogo() {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 256 165">
    <path fill="#0364b8" d="m154.66 110.682 52.842-50.534c-10.976-42.8-54.57-68.597-97.37-57.62a80 80 0 0 0-46.952 33.51c.817-.02 91.48 74.644 91.48 74.644" />
    <path fill="#0078d4" d="m97.618 45.552-.002.009a63.7 63.7 0 0 0-33.619-9.543c-.274 0-.544.017-.818.02C27.852 36.476-.432 65.47.005 100.798a63.97 63.97 0 0 0 11.493 35.798l79.165-9.915 60.694-48.94z" />
    <path fill="#1490df" d="M207.502 60.148a53 53 0 0 0-3.51-.131 51.8 51.8 0 0 0-20.61 4.254l-.002-.005-32.022 13.475 35.302 43.607 63.11 15.341c13.62-25.283 4.164-56.82-21.12-70.44a52 52 0 0 0-21.148-6.1" />
    <path fill="#28a8ea" d="M11.498 136.596a63.91 63.91 0 0 0 52.5 27.417h139.994a51.99 51.99 0 0 0 45.778-27.323l-98.413-58.95z" />
  </svg>;
}

type CloudProvider = "dropbox" | "onedrive";

type Props = {
  provider: CloudProvider;
  token?: string;
  connection?: LmsConnection;
  available: boolean;
  loading: boolean;
  busy: boolean;
  syncing: boolean;
  importing: string | null;
  completed: Set<string>;
  books: LibraryBook[];
  error: string;
  note: string;
  dropboxAppKey?: string | null;
  onClose: () => void;
  onConnect: (accountType?: "personal" | "organization") => void;
  onDisconnect: () => void;
  onPickFiles: () => void;
};

export default function CloudPicker({
  provider, token, connection, available, loading, busy, syncing, importing, completed, books,
  error, note, dropboxAppKey, onClose, onConnect, onDisconnect, onPickFiles,
}: Props) {
  const title = provider === "dropbox" ? "Dropbox" : "Microsoft OneDrive";
  const connected = !!token && connection?.status === "connected";
  const sourcePrefix = lmsSourceIdentifier(provider, { key: "file:" });
  const watchedIds = connection?.watchedFileIds ?? connection?.watchedFiles?.map((file) => file.id) ?? [];
  const [treeFiles, setTreeFiles] = useState<LmsFile[]>([]);
  const [chooserState, setChooserState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [chooserError, setChooserError] = useState("");
  const [choosingAccount, setChoosingAccount] = useState(false);

  useEffect(() => {
    if (!token || !connected || connection?.watchedFiles?.length || !watchedIds.length) {
      setTreeFiles([]);
      return;
    }
    const controller = new AbortController();
    void fetchLmsTree(token, provider, controller.signal).then((tree) => {
      if (!controller.signal.aborted) setTreeFiles(tree.files);
    }).catch(() => { /* Connection metadata remains the fallback. */ });
    return () => controller.abort();
  }, [token, connected, provider, connection?.watchedFiles?.length, watchedIds.join(",")]);

  useEffect(() => {
    if (provider !== "dropbox" || !token || !available || !dropboxAppKey) {
      setChooserState("idle");
      setChooserError("");
      return;
    }
    let cancelled = false;
    setChooserState("loading");
    setChooserError("");
    void loadDropboxChooser(dropboxAppKey).then((api) => {
      if (cancelled) return;
      if (typeof api.isBrowserSupported === "function" && !api.isBrowserSupported()) {
        setChooserState("error");
        setChooserError("Dropbox file chooser isn't supported in this browser.");
        return;
      }
      setChooserState("ready");
    }).catch((cause) => {
      if (cancelled) return;
      setChooserState("error");
      setChooserError(cause instanceof CloudImportError ? cause.message : "Dropbox file chooser couldn't load.");
    });
    return () => { cancelled = true; };
  }, [provider, token, available, dropboxAppKey]);

  const files: LmsSelectedFile[] = useMemo(() => {
    if (connection?.watchedFiles?.length) return connection.watchedFiles;
    return treeFiles.map((file) => ({
      id: file.downloadId,
      name: file.name,
      mimeType: file.mimeType,
      size: file.size,
      updatedAt: file.updatedAt,
    }));
  }, [connection?.watchedFiles, treeFiles]);

  const imported = useMemo(() => new Map(books.flatMap((book) =>
    book.sourceIdentifier?.startsWith(sourcePrefix)
      ? [[book.sourceIdentifier.slice(sourcePrefix.length), book] as const] : [])), [books, sourcePrefix]);

  const providerAvailable = available && (provider !== "dropbox" || !!dropboxAppKey);
  const subtitle = connection?.accountLabel && connection.accountLabel !== title
    ? `${connection.accountLabel}${provider === "onedrive" && connection.accountType
      ? ` · ${connection.accountType === "organization" ? "Work or school" : "Personal"}`
      : ""}`
    : "";
  const intro = provider === "dropbox"
    ? !token ? "Sign in to choose files from Dropbox."
      : !providerAvailable ? "Dropbox isn't configured on this server."
        : "Choose files from Dropbox. You can open folders to find files; Dropbox only shares the files you select with FreeReader."
    : !token ? "Sign in to connect Microsoft OneDrive."
      : !connected ? "Connect Microsoft OneDrive to bring files into FreeReader. Use your personal or work or school account. FreeReader requests read-only access to the files you choose."
        : "Choose files from Microsoft OneDrive. You can open folders to find files and select multiple documents at once.";
  const displayedError = error || chooserError;
  const dropboxReady = chooserState === "ready";
  const pickDisabled = busy || !providerAvailable || (provider === "dropbox" && !dropboxReady);
  const pickLabel = provider === "dropbox"
    ? chooserState === "loading" ? "Loading…"
      : chooserState === "error" || !providerAvailable ? "Dropbox unavailable"
        : busy ? (syncing ? "Importing…" : "Opening…") : "Choose files"
    : busy ? (syncing ? "Importing…" : "Opening…") : files.length ? "Add more files" : "Choose files";

  return <div className={`${reader.modalBackdrop} ${styles.overlay}`} onMouseDown={onClose}>
    <div className={`${reader.modal} ${styles.dialog} ph-no-capture ph-mask`} role="dialog" aria-modal="true" aria-label={title}
      onMouseDown={(event) => event.stopPropagation()}>
      <header className={styles.header}>
        {provider === "dropbox" ? <DropboxLogo /> : <OneDriveLogo />}
        <div><h2>{title}</h2>{subtitle && <span>{subtitle}</span>}</div>
        <button type="button" aria-label={`Close ${title}`} className={styles.close} onClick={onClose}><ReaderIcon name="close" /></button>
      </header>
      {displayedError && <p role="alert">{displayedError}</p>}
      {note && !displayedError && <p role="status">{note}</p>}
      <p className={styles.fileIntro}>{choosingAccount && !connected
        ? "Choose the type of Microsoft account to use. You'll sign in through Microsoft's own page."
        : intro}</p>
      {connected && <div className={styles.list} aria-label={`Selected ${title} files`} aria-live="polite">
        {!files.length
          ? <div className={styles.empty}>No files selected yet. Choose files from {title} to add them to your library.</div>
          : files.map((file) => {
            const book = imported.get(file.id);
            const pending = importing === file.id || syncing;
            const saved = !!book || completed.has(file.id);
            return <div key={file.id} className={styles.row}>
              <DriveIcon item={{ id: file.id, name: file.name, kind: "file", mimeType: file.mimeType }} />
              <span className={styles.name}>
                <span title={file.name}>{file.name}</span>
                {saved ? <span className={styles.synced}>Synced</span>
                  : <span className={styles.pending}>{pending ? "Importing…" : "Not imported"}</span>}
              </span>
            </div>;
          })}
      </div>}
      <footer className={styles.footer}>
        {connection && <button type="button" disabled={busy} onClick={onDisconnect}>
          {provider === "dropbox" ? "Clear selection" : "Disconnect"}
        </button>}
        {loading ? <span role="status">Loading…</span> : !token ? (
          <button type="button" className={styles.primary} disabled={busy} onClick={() => onConnect()}>
            {available === false ? `${title} unavailable` : "Sign in"}
          </button>
        ) : provider === "dropbox" ? <>
          {connected && <button type="button" onClick={onClose}>Done</button>}
          <button type="button" className={styles.primary} disabled={pickDisabled} onClick={onPickFiles}
            aria-busy={busy}>
            {pickLabel}
          </button>
        </> : connected ? <>
          <button type="button" onClick={onClose}>Done</button>
          <button type="button" className={styles.primary} disabled={busy || !available} onClick={onPickFiles}
            aria-busy={busy}>
            {pickLabel}
          </button>
        </> : choosingAccount ? <>
          <button type="button" disabled={busy} onClick={() => setChoosingAccount(false)}>Back</button>
          <span className={styles.accountChoices}>
            <button type="button" className={styles.primary} disabled={busy || !available}
              onClick={() => { setChoosingAccount(false); onConnect("personal"); }}>
              {busy ? "Connecting…" : "Personal account"}
            </button>
            <button type="button" className={styles.primary} disabled={busy || !available}
              onClick={() => { setChoosingAccount(false); onConnect("organization"); }}>
              {busy ? "Connecting…" : "Work or school"}
            </button>
          </span>
        </> : (
          <button type="button" className={styles.primary} disabled={busy || !available}
            onClick={() => setChoosingAccount(true)}>
            {!available ? "OneDrive unavailable" : busy ? "Connecting…" : connection ? "Reconnect" : "Connect Microsoft OneDrive"}
          </button>
        )}
      </footer>
    </div>
  </div>;
}
