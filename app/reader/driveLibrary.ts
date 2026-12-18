import { listAllAccountSyncRecords, listBooks, listFolders } from "./storage";
import type { LibraryBook, LibraryFolder } from "./types";

export const DRIVE_SOURCE = "lms:google_drive:file:";
export const CLOUD_SOURCES = {
  google_drive: DRIVE_SOURCE,
  dropbox: "lms:dropbox:file:",
  onedrive: "lms:onedrive:file:",
} as const;
export type CloudSourceProvider = keyof typeof CLOUD_SOURCES;

export function cloudProviderForSourceIdentifier(value?: string): CloudSourceProvider | undefined {
  return (Object.entries(CLOUD_SOURCES) as [CloudSourceProvider, string][])
    .find(([, prefix]) => value?.startsWith(prefix))?.[0];
}

export function isCloudSourceIdentifier(value?: string): boolean {
  return cloudProviderForSourceIdentifier(value) !== undefined;
}

export async function lmsFolderId(ownerId: string, provider: string, key: string): Promise<string> {
  const data = new TextEncoder().encode(`freereader-lms-folder:${ownerId}:${provider}:${key}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data)).slice(0, 16);
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// IndexedDB is shared by accounts on this device. Older Drive imports have
// no owner field; recover it only via a known root or a prior sync record.
export async function scopeDriveLibrary(owner: string | undefined, books: LibraryBook[], folders: LibraryFolder[]) {
  const roots = folders.filter((folder) => !folder.parentId && folder.name === "Google Drive");
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const ownRoot = owner && roots.length ? await lmsFolderId(owner, "google_drive", "root") : undefined;
  const legacy = books.filter((book) => book.sourceIdentifier?.startsWith(DRIVE_SOURCE) && !book.driveOwnerId);
  const records = legacy.length ? await listAllAccountSyncRecords() : [];
  const identities = new Map(records.map((row) => [row.itemId, row.ownerId]));
  const knownRoots = new Set(roots.filter((root) => root.id === ownRoot || root.driveOwnerId).map((r) => r.id));
  const ownBooks = new Set<string>();
  for (const book of legacy) {
    let folder = byId.get(book.parentId ?? "");
    const seen = new Set<string>();
    while (folder?.parentId && !seen.has(folder.id)) {
      seen.add(folder.id);
      folder = byId.get(folder.parentId);
    }
    if (folder?.name === "Google Drive") knownRoots.add(folder.id);
    if (ownRoot && folder?.id === ownRoot) ownBooks.add(book.id);
  }
  function allowed(folderId?: string): boolean {
    const seen = new Set<string>();
    while (folderId && !seen.has(folderId)) {
      const folder = byId.get(folderId);
      if (!folder) break;
      if (folder.driveOwnerId) return folder.driveOwnerId === owner;
      if (!folder.parentId && folder.name === "Google Drive") return folder.id === ownRoot;
      if (knownRoots.has(folder.id)) return folder.id === ownRoot;
      seen.add(folderId);
      folderId = folder.parentId;
    }
    return true;
  }
  return {
    books: books.filter((book) => {
      if (book.driveOwnerId) return book.driveOwnerId === owner;
      if (!book.sourceIdentifier?.startsWith(DRIVE_SOURCE)) return true;
      if (!owner) return false;
      if (identities.has(book.id)) return identities.get(book.id) === owner;
      return ownBooks.has(book.id);
    }),
    folders: folders.filter((folder) => allowed(folder.id)),
  };
}

export async function listReaderLibrary(owner?: string) {
  const [books, folders] = await Promise.all([listBooks(), listFolders()]);
  return scopeDriveLibrary(owner, books, folders);
}

export function folderFileCounts(books: LibraryBook[], folders: LibraryFolder[]) {
  const parents = new Map(folders.map((item) => [item.id, item.parentId]));
  const known = new Set(parents.keys());
  const totals = new Map<string, number>();
  for (const book of books) {
    const seen = new Set<string>();
    let id = book.parentId;
    while (id && known.has(id) && !seen.has(id)) {
      seen.add(id);
      totals.set(id, (totals.get(id) ?? 0) + 1);
      id = parents.get(id);
    }
  }
  return totals;
}
