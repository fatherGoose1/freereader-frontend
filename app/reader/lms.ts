import { MAX_IMPORT_BYTES } from "./importFormats";
import { parseFile } from "./importers";
import { READING_CHUNK_REVISION } from "./readingChunks";
import { nativeSourceIds, saveBook, saveFolder, saveImportedBook } from "./storage";
import { listReaderLibrary, lmsFolderId } from "./driveLibrary";
import { refreshPdfNarration } from "./pdfNarration";
export { lmsFolderId } from "./driveLibrary";
import type { LibraryBook, LibraryFolder } from "./types";

const API = "/api/reader-lms";

export type LmsProvider = "google_classroom" | "canvas" | "google_drive";
export const LMS_PROVIDERS: LmsProvider[] = ["google_drive"];
export const LMS_LABELS: Record<LmsProvider, string> = {
  google_classroom: "Google Classroom",
  canvas: "Canvas LMS",
  google_drive: "Google Drive",
};

export type LmsFolder = {
  key: string;
  name: string;
  parentKey: string | null;
};

export type LmsFile = {
  key: string;
  name: string;
  mimeType: string;
  size: number;
  updatedAt?: string | null;
  folderKey: string;
  downloadId: string;
};

export type LmsTree = {
  provider: LmsProvider;
  label?: string;
  syncedAt?: string;
  folders: LmsFolder[];
  files: LmsFile[];
  counts?: { folders?: number; files?: number; skipped?: number };
};

export type LmsConnection = {
  provider: LmsProvider;
  providerLabel?: string;
  connected: boolean;
  accountLabel?: string | null;
  instanceUrl?: string | null;
  watchFolderId?: string | null;
  watchFolderName?: string | null;
  watchedFileIds?: string[] | null;
  scopeMode?: "file" | "readonly";
  status: "connected" | "error" | string;
  lastError?: string | null;
  lastSyncAt?: string | null;
  connectedAt?: string | null;
};

export type LmsConnectionsResponse = {
  connections: LmsConnection[];
  available: Record<LmsProvider, boolean>;
  canvasDefaultUrl?: string | null;
};

export type LmsDriveBrowseItem = {
  id: string;
  name: string;
  kind: "folder" | "file";
  fileCount?: number | null;
  sourceMimeType?: string;
  mimeType?: string;
  size?: number;
  updatedAt?: string | null;
};

export type LmsDriveBrowseResult = {
  folderId: string;
  name: string;
  items: LmsDriveBrowseItem[];
};

export type LmsSyncProgress = {
  provider: LmsProvider;
  phase: "listing" | "download" | "import";
  index: number;
  total: number;
  name?: string;
};

export type LmsSyncResult = {
  provider: LmsProvider;
  label: string;
  folders: number;
  files: number;
  imported: number;
  updated: number;
  skipped: number;
  failed: number;
  providerSkipped: number;
  savedIds: Set<string>;
  folderKeys: Set<string>;
  newFolders: number;
  failures: Map<string, string>;
};

export class LmsError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
    this.name = "LmsError";
  }
}

async function api<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new LmsError(payload?.error ?? "lms_request_failed", response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function normalizeCanvasUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new LmsError("invalid_instance_url", 400);
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new LmsError("invalid_instance_url", 400);
  }
  if (url.protocol !== "https:" || url.username || url.password
    || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    throw new LmsError("invalid_instance_url", 400);
  }
  if (url.port && url.port !== "443") throw new LmsError("invalid_instance_url", 400);
  if (!url.hostname.includes(".") || url.hostname === "localhost") {
    throw new LmsError("invalid_instance_url", 400);
  }
  return `https://${url.hostname.toLowerCase()}`;
}

export function safeLmsAuthorizationUrl(provider: LmsProvider, raw: string, instanceUrl?: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new LmsError("invalid_authorization_url", 502);
  }
  if (url.protocol !== "https:") throw new LmsError("invalid_authorization_url", 502);
  if (provider === "google_classroom" || provider === "google_drive") {
    if (url.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth" || url.username || url.password) {
      throw new LmsError("invalid_authorization_url", 502);
    }
  } else {
    if (!instanceUrl) throw new LmsError("invalid_instance_url", 400);
    const expected = new URL(normalizeCanvasUrl(instanceUrl));
    if (url.hostname !== expected.hostname || url.pathname !== "/login/oauth2/auth") {
      throw new LmsError("invalid_authorization_url", 502);
    }
  }
  return url.toString();
}

export function fetchLmsConnections(token: string): Promise<LmsConnectionsResponse> {
  return api<LmsConnectionsResponse>("/connections", token);
}

export async function startLmsAuthorization(
  token: string,
  provider: LmsProvider,
  instanceUrl?: string,
): Promise<string> {
  const body = provider === "canvas" ? { instanceUrl: normalizeCanvasUrl(instanceUrl ?? "") } : {};
  const result = await api<{ url?: unknown }>(`/connections/${provider}/authorize`, token, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!result || typeof result.url !== "string") throw new LmsError("invalid_authorization_url", 502);
  return safeLmsAuthorizationUrl(provider, result.url, instanceUrl);
}

export async function startLmsDrivePick(token: string, signal?: AbortSignal): Promise<string> {
  const result = await api<{ url?: unknown }>("/connections/google_drive/pick", token, {
    method: "POST",
    body: JSON.stringify({}),
    signal,
  });
  if (!result || typeof result.url !== "string") throw new LmsError("invalid_authorization_url", 502);
  return safeLmsAuthorizationUrl("google_drive", result.url);
}

export async function disconnectLms(token: string, provider: LmsProvider): Promise<void> {
  await api(`/connections/${provider}`, token, { method: "DELETE" });
}

export async function setLmsDriveItem(token: string, item: string, signal?: AbortSignal) {
  const result = await api<{ connection?: LmsConnection; file?: LmsFile }>("/connections/google_drive/folder", token, {
    method: "PUT",
    signal,
    body: JSON.stringify({ item }),
  });
  if (!result?.connection || typeof result.connection !== "object") {
    throw new LmsError("invalid_folder", 502);
  }
  return { ...result.connection, file: result.file };
}

export async function browseLmsDrive(
  token: string,
  folderId = "root",
  signal?: AbortSignal,
): Promise<LmsDriveBrowseResult> {
  if (!/^[\w-]{1,200}$/.test(folderId)) throw new LmsError("invalid_folder", 400);
  const result = await api<LmsDriveBrowseResult>(
    `/connections/google_drive/browse/${encodeURIComponent(folderId)}`,
    token, { signal },
  );
  if (result?.folderId !== folderId || !Array.isArray(result.items)) {
    throw new LmsError("invalid_drive_listing", 502);
  }
  return result;
}

export async function fetchLmsTree(token: string, provider: LmsProvider, signal?: AbortSignal): Promise<LmsTree> {
  const tree = await api<LmsTree>(`/connections/${provider}/tree`, token, { signal });
  if (tree?.provider !== provider || !Array.isArray(tree.folders) || !Array.isArray(tree.files)) {
    throw new LmsError("invalid_lms_tree", 502);
  }
  return tree;
}

function filenameFromDisposition(value: string | null): string | undefined {
  if (!value) return undefined;
  const encoded = value.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1];
  const plain = value.match(/filename\s*=\s*(?:"([^"]+)"|([^;]+))/i);
  try {
    const name = decodeURIComponent(encoded ?? plain?.[1] ?? plain?.[2]?.trim() ?? "");
    const cleaned = name.replace(/[\\/]/g, "_").replace(/[\x00-\x1f\x7f]/g, "").trim();
    return cleaned || undefined;
  } catch {
    return plain?.[1] ?? plain?.[2]?.trim() ?? undefined;
  }
}

export async function downloadLmsFile(token: string, provider: LmsProvider, file: LmsFile, signal?: AbortSignal): Promise<File> {
  if (!/^[\w-]{1,200}$/.test(file.downloadId)) throw new LmsError("invalid_file_id", 400);
  const response = await fetch(
    `${API}/connections/${provider}/files/${encodeURIComponent(file.downloadId)}/download`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error", signal },
  );
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new LmsError(payload?.error ?? "download_failed", response.status);
  }
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > MAX_IMPORT_BYTES) {
    await response.body?.cancel();
    throw new LmsError("file_too_large", 413);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new LmsError("empty_file", 422);
  let size = 0;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_IMPORT_BYTES) {
        await reader.cancel();
        throw new LmsError("file_too_large", 413);
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  if (!size) throw new LmsError("empty_file", 422);
  const name = filenameFromDisposition(response.headers.get("content-disposition")) ?? file.name;
  const type = file.mimeType || response.headers.get("content-type") || "";
  return new File(chunks, name, { type });
}

export function lmsSourceIdentifier(provider: LmsProvider, file: Pick<LmsFile, "key">): string {
  return `lms:${provider}:${file.key}`;
}

export async function syncLmsProvider(
  token: string,
  ownerId: string,
  provider: LmsProvider,
  hooks: { onProgress?: (progress: LmsSyncProgress) => void; signal?: AbortSignal;
    selectedFile?: LmsFile; selectedFiles?: LmsFile[]; isOpen?: (id: string) => boolean } = {},
): Promise<LmsSyncResult> {
  hooks.onProgress?.({ provider, phase: "listing", index: 0, total: 0 });
  const { signal } = hooks;
  const selectedFiles = hooks.selectedFiles ?? (hooks.selectedFile ? [hooks.selectedFile] : undefined);
  const selection = Boolean(selectedFiles);
  const tree: LmsTree = selectedFiles ? { provider, files: selectedFiles, folders: [] }
    : await fetchLmsTree(token, provider, signal);
  const label = typeof tree.label === "string" && tree.label.trim() ? tree.label.trim() : LMS_LABELS[provider];
  const [{ books: existingBooks, folders: localFolders }, originals] = await Promise.all([
    listReaderLibrary(ownerId), nativeSourceIds(),
  ]);
  const ownership = provider === "google_drive" ? { driveOwnerId: ownerId } : {};
  const foldersById = new Map(localFolders.map((folder) => [folder.id, folder]));
  const treeFolders = new Map<string, LmsFolder>();
  for (const folder of tree.folders) {
    if (folder && typeof folder.key === "string" && typeof folder.name === "string") {
      treeFolders.set(folder.key, folder);
    }
  }
  if (!treeFolders.has("root")) {
    treeFolders.set("root", { key: "root", name: label, parentKey: null });
  }
  const folderIdByKey = new Map<string, string>();
  const now = new Date().toISOString();
  let updated = 0;
  let newFolders = 0;

  async function ensureFolder(key: string, chain = new Set<string>()): Promise<string | undefined> {
    const cached = folderIdByKey.get(key);
    if (cached) return cached;
    const item = treeFolders.get(key);
    if (!item || chain.has(key)) return undefined;
    chain.add(key);
    let parentId: string | undefined;
    if (item.parentKey && item.parentKey !== key) {
      parentId = await ensureFolder(item.parentKey, chain);
    }
    const id = await lmsFolderId(ownerId, provider, key);
    signal?.throwIfAborted();
    const name = (item.name.trim() || "Folder").slice(0, 80);
    const existing = foldersById.get(id);
    if (!existing) {
      const folder: LibraryFolder = { id, name, parentId, createdAt: now, updatedAt: now, ...ownership };
      await saveFolder(folder);
      newFolders++;
      foldersById.set(id, folder);
    } else if (existing.name !== name || existing.parentId !== parentId) {
      const folder: LibraryFolder = { ...existing, name, parentId, updatedAt: now };
      await saveFolder(folder);
      foldersById.set(id, folder);
      updated += 1;
    }
    folderIdByKey.set(key, id);
    return id;
  }

  for (const key of treeFolders.keys()) await ensureFolder(key);
  const rootId = folderIdByKey.get("root");

  const existingBySource = new Map<string, LibraryBook>();
  for (const book of existingBooks) {
    if (book.sourceIdentifier) existingBySource.set(book.sourceIdentifier, book);
  }
  const savedIds = new Set<string>();
  const failures = new Map<string, string>();
  let imported = 0;
  let skipped = 0;
  let failed = 0;
  const total = tree.files.length;
  for (const [offset, file] of tree.files.entries()) {
    signal?.throwIfAborted();
    const index = offset + 1;
    if (!file || typeof file.key !== "string" || typeof file.name !== "string"
      || typeof file.downloadId !== "string" || !file.downloadId) {
      failed += 1;
      continue;
    }
    const parentId = folderIdByKey.get(file.folderKey) ?? rootId;
    if (!parentId) {
      failed += 1;
      continue;
    }
    const sourceIdentifier = lmsSourceIdentifier(provider, file);
    const remoteUpdatedRaw = typeof file.updatedAt === "string" ? file.updatedAt : "";
    const remoteUpdatedMs = Date.parse(remoteUpdatedRaw);
    const existing = existingBySource.get(sourceIdentifier);
    if (existing) {
      const baselineMs = Date.parse(existing.driveModifiedAt ?? existing.createdAt);
      const missingOriginal = (existing.format === "epub" || existing.format === "pdf") && !originals.has(existing.id);
      const changed = missingOriginal || remoteUpdatedMs > baselineMs;
      if (hooks.isOpen?.(existing.id)) continue; // Never overwrite a live playback cursor.
      if (!changed) {
        const move = existing.parentId !== parentId && !selection;
        if (move || (provider === "google_drive" && !existing.driveOwnerId)) {
          const moved: LibraryBook = { ...existing, ...ownership, parentId: move ? parentId : existing.parentId,
            updatedAt: new Date().toISOString() };
          await saveBook(moved);
          existingBySource.set(sourceIdentifier, moved);
          updated += 1;
        }
        savedIds.add(file.downloadId);
        skipped += 1;
        continue;
      }
    }
    hooks.onProgress?.({ provider, phase: "download", index, total, name: file.name });
    let downloaded: File;
    let parsed;
    try {
      downloaded = await downloadLmsFile(token, provider, file, signal);
      parsed = await parseFile(downloaded);
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof LmsError && error.status === 401) throw error;
      failures.set(file.downloadId, error instanceof Error && "code" in error ? String(error.code) : "parse_failed");
      failed += 1;
      continue;
    }
    if (existing && hooks.isOpen?.(existing.id)) continue;
    const bookNow = new Date().toISOString();
    const prior = existing?.format === "pdf" && parsed.format === "pdf" ? refreshPdfNarration(existing, parsed) : existing;
    const blockIndex = Math.min(prior?.position.blockIndex ?? 0, parsed.blocks.length - 1);
    const book: LibraryBook = {
      ...prior,
      id: prior?.id ?? crypto.randomUUID(),
      ...parsed,
      ...ownership,
      driveModifiedAt: remoteUpdatedRaw || undefined,
      cover: parsed.cover ?? prior?.cover,
      chunkingRevision: READING_CHUNK_REVISION,
      sourceName: downloaded.name || file.name,
      sourceIdentifier,
      parentId: selection && prior ? prior.parentId : parentId,
      size: downloaded.size,
      createdAt: prior?.createdAt ?? bookNow,
      updatedAt: bookNow,
      position: { blockIndex, offsetSeconds: prior?.blocks[blockIndex]?.text === parsed.blocks[blockIndex]?.text
        ? prior?.position.offsetSeconds ?? 0 : 0, speed: prior?.position.speed ?? 1, updatedAt: bookNow },
    };
    try {
      await saveImportedBook(book, downloaded, signal);
    } catch {
      signal?.throwIfAborted();
      throw new LmsError("storage_failed", 0);
    }
    existingBySource.set(sourceIdentifier, book);
    savedIds.add(file.downloadId);
    if (existing) updated++; else imported++;
    hooks.onProgress?.({ provider, phase: "import", index, total, name: file.name });
  }
  return {
    savedIds, failures, newFolders, folderKeys: new Set(folderIdByKey.keys()),
    provider,
    label,
    folders: tree.folders.length,
    files: total,
    imported,
    updated,
    skipped,
    failed,
    providerSkipped: Number.isFinite(tree.counts?.skipped) ? Number(tree.counts?.skipped) : 0,
  };
}
