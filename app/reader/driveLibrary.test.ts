import assert from "node:assert/strict";
import { before, test, after } from "node:test";
import { indexedDB as fakeIndexedDB } from "fake-indexeddb";
import { gunzipSync } from "node:zlib";
import { folderFileCounts, lmsFolderId, scopeDriveLibrary } from "./driveLibrary";
import { getNativeSource, listBooks, listFolders, removeBook, removeFolder, saveImportedBook } from "./storage";
import { encodeCloudDocument } from "./accountSync";
import type { LibraryBook, LibraryFolder } from "./types";

before(() => { Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: fakeIndexedDB }); });
after(async () => {
  for (const book of await listBooks()) await removeBook(book.id);
  for (const folder of await listFolders()) await removeFolder(folder.id);
});

const stamp = "2026-01-01T00:00:00Z";
function book(overrides: Partial<LibraryBook>): LibraryBook {
  return { id: crypto.randomUUID(), title: "Book", format: "txt", sourceName: "book.txt", size: 4,
    createdAt: stamp, updatedAt: stamp, chapters: [], blocks: [{ index: 0, text: "text", chapterIndex: 0, isHeading: false }],
    position: { blockIndex: 0, offsetSeconds: 0, speed: 1 }, ...overrides };
}
function folder(overrides: Partial<LibraryFolder>): LibraryFolder {
  return { id: crypto.randomUUID(), name: "Folder", createdAt: stamp, updatedAt: stamp, ...overrides };
}

test("owner scoping filters legacy Drive folders and books while retaining ordinary library items", async () => {
  const rootA = folder({ id: await lmsFolderId("owner-a", "google_drive", "root"), name: "Google Drive", driveOwnerId: "owner-a" });
  const rootB = folder({ id: await lmsFolderId("owner-b", "google_drive", "root"), name: "Google Drive", driveOwnerId: "owner-b" });
  const legacyRoot = folder({ name: "Google Drive" });
  const childA = folder({ name: "Child", parentId: rootA.id, driveOwnerId: "owner-a" });
  const normal = folder({ name: "Personal" });
  const own = book({ driveOwnerId: "owner-a", parentId: rootA.id, sourceIdentifier: "lms:google_drive:file:a" });
  const legacy = book({ id: crypto.randomUUID(), parentId: rootA.id, sourceIdentifier: "lms:google_drive:file:legacy" });
  const other = book({ driveOwnerId: "owner-b", parentId: rootB.id, sourceIdentifier: "lms:google_drive:file:b" });
  const orphan = book({ sourceIdentifier: "lms:google_drive:file:old", parentId: legacyRoot.id });
  const regular = book({ parentId: normal.id, sourceIdentifier: "author-book:1" });
  const folders = [rootA, rootB, legacyRoot, childA, normal];
  const books = [own, legacy, other, orphan, regular];
  const a = await scopeDriveLibrary("owner-a", books, folders);
  assert.deepEqual(a.folders.map((item) => item.id), [rootA.id, childA.id, normal.id]);
  assert.deepEqual(a.books.map((item) => item.id), [own.id, legacy.id, regular.id]);
  const guest = await scopeDriveLibrary(undefined, books, folders);
  assert.deepEqual(guest.folders.map((item) => item.id), [normal.id]);
  assert.deepEqual(guest.books.map((item) => item.id), [regular.id]);
});

test("folder file counts include nested documents and ignore folder counting", () => {
  const root = folder({ id: "root" });
  const child = folder({ id: "child", parentId: "root" });
  const grandchild = folder({ id: "grand", parentId: "child" });
  const books = [book({ parentId: "root" }), book({ parentId: "child" }), book({ parentId: "grand" }),
    book({ parentId: undefined }), book({ parentId: "other" })];
  assert.deepEqual(Object.fromEntries(folderFileCounts(books, [root, child, grandchild])), { root: 3, child: 2, grand: 1 });
});

test("Drive ownership and modification markers remain local when encoding cloud documents", async () => {
  const sourceBytes = new TextEncoder().encode("%PDF-1.4 test");
  const item = book({ format: "pdf", sourceName: "test.pdf", driveOwnerId: "owner-a",
    driveModifiedAt: stamp, sourceIdentifier: "lms:google_drive:file:pdf1" });
  await saveImportedBook(item, new File([sourceBytes], "test.pdf", { type: "application/pdf" }));
  assert.deepEqual([...new Uint8Array(await (await getNativeSource(item.id))!.arrayBuffer())], [...sourceBytes]);
  const encoded = await encodeCloudDocument(item);
  const envelope = JSON.parse(gunzipSync(encoded).toString());
  assert.equal(envelope.document.driveOwnerId, undefined);
  assert.equal(envelope.document.driveModifiedAt, undefined);
  assert.equal(envelope.document.sourceIdentifier, "lms:google_drive:file:pdf1");
});
