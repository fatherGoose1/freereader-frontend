import assert from "node:assert/strict";
import { afterEach, before, test } from "node:test";
import { indexedDB as fakeIndexedDB } from "fake-indexeddb";
import { browseLmsDrive, lmsFolderId, normalizeCanvasUrl, safeLmsAuthorizationUrl, setLmsDriveItem, startLmsAuthorization, startLmsDrivePick, syncLmsProvider, type LmsFile, type LmsFolder, type LmsProvider } from "./lms";
import { listBooks, listFolders, removeBook, removeFolder, saveBook } from "./storage";

before(() => { Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: fakeIndexedDB }); });

async function clearLibrary() {
  for (const book of await listBooks()) await removeBook(book.id);
  for (const folder of await listFolders()) await removeFolder(folder.id);
}

afterEach(async () => { await clearLibrary(); });

const prose = "This course reading explains the material in enough detail to become a readable document in FreeReader.";

function tree(files: LmsFile[] = [
  { key: "file:f1", name: "Syllabus.txt", mimeType: "text/plain", size: prose.length, folderKey: "drive:d1", downloadId: "f1" },
  { key: "file:f2", name: "Second.txt", mimeType: "text/plain", size: prose.length, folderKey: "course:c1", downloadId: "f2" },
], folders: LmsFolder[] = [
  { key: "root", name: "Google Classroom", parentKey: null },
  { key: "course:c1", name: "Biology", parentKey: "root" },
  { key: "drive:d1", name: "Labs", parentKey: "course:c1" },
], provider: LmsProvider = "google_classroom") {
  return {
    provider,
    label: provider === "canvas" ? "Canvas LMS" : provider === "google_drive" ? "Google Drive" : "Google Classroom",
    folders,
    files,
    counts: { folders: folders.length, files: files.length, skipped: 4 },
  };
}

test("Canvas URLs and authorization URLs are restricted to safe HTTPS providers", () => {
  assert.equal(normalizeCanvasUrl("canvas.school.edu"), "https://canvas.school.edu");
  assert.equal(normalizeCanvasUrl("https://Canvas.School.edu/"), "https://canvas.school.edu");
  for (const value of ["", "http://canvas.school.edu", "https://canvas.school.edu/courses",
    "https://canvas.school.edu?x=1", "https://user:pass@canvas.school.edu", "https://localhost",
    "https://canvas.school.edu:8443"]) {
    assert.throws(() => normalizeCanvasUrl(value), /invalid_instance_url/);
  }
  assert.equal(
    safeLmsAuthorizationUrl("google_classroom", "https://accounts.google.com/o/oauth2/v2/auth?state=x"),
    "https://accounts.google.com/o/oauth2/v2/auth?state=x",
  );
  assert.throws(
    () => safeLmsAuthorizationUrl("google_classroom", "https://accounts.google.com.evil.test/oauth"),
    /invalid_authorization_url/,
  );
  assert.equal(
    safeLmsAuthorizationUrl("canvas", "https://canvas.school.edu/login/oauth2/auth?state=x", "https://canvas.school.edu"),
    "https://canvas.school.edu/login/oauth2/auth?state=x",
  );
  assert.throws(
    () => safeLmsAuthorizationUrl("canvas", "https://evil.test/login/oauth2/auth", "https://canvas.school.edu"),
    /invalid_authorization_url/,
  );
});

test("Google Drive authorization, browsing, and item selection stay on the Drive flow", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer account-token");
    if (path === "/api/reader-lms/connections/google_drive/authorize") {
      assert.equal(init?.method, "POST");
      assert.deepEqual(JSON.parse(String(init?.body)), {});
      return Response.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?state=drive" });
    }
    if (path === "/api/reader-lms/connections/google_drive/browse/root") {
      return Response.json({ folderId: "root", name: "My Drive", items: [
        { id: "fold1", name: "Course Uploads", kind: "folder" },
        { id: "file1", name: "Reading.pdf", kind: "file", mimeType: "application/pdf", size: 10 },
      ] });
    }
    if (path === "/api/reader-lms/connections/google_drive/folder") {
      assert.equal(init?.method, "PUT");
      assert.deepEqual(JSON.parse(String(init?.body)), { item: "abc123" });
      return Response.json({ connection: {
        provider: "google_drive", connected: true, status: "connected",
        watchFolderId: "abc123", watchFolderName: "Course Uploads",
      } });
    }
    throw new Error(`Unexpected LMS request: ${path}`);
  });
  assert.equal(
    await startLmsAuthorization("account-token", "google_drive"),
    "https://accounts.google.com/o/oauth2/v2/auth?state=drive",
  );
  const listing = await browseLmsDrive("account-token");
  assert.equal(listing.name, "My Drive");
  assert.deepEqual(listing.items.map((item) => item.kind), ["folder", "file"]);
  const connection = await setLmsDriveItem("account-token", "abc123");
  assert.equal(connection.watchFolderId, "abc123");
  assert.equal(connection.watchFolderName, "Course Uploads");
  assert.equal(fetch.mock.callCount(), 3);
});

test("Google Drive file-scope picking uses the backend OAuth Picker flow", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(String(input), "/api/reader-lms/connections/google_drive/pick");
    assert.equal(init?.method, "POST");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer account-token");
    assert.deepEqual(JSON.parse(String(init?.body)), {});
    return Response.json({ url: "https://accounts.google.com/o/oauth2/v2/auth?state=pick&trigger_onepick=true" });
  });
  assert.equal(
    await startLmsDrivePick("account-token"),
    "https://accounts.google.com/o/oauth2/v2/auth?state=pick&trigger_onepick=true",
  );
  assert.equal(fetch.mock.callCount(), 1);
  fetch.mock.mockImplementation(async () => Response.json({ url: "https://evil.example/oauth" }));
  await assert.rejects(() => startLmsDrivePick("account-token"), /invalid_authorization_url/);
});

test("deterministic LMS folder IDs are stable and account and provider scoped", async () => {
  const first = await lmsFolderId("owner-a", "google_classroom", "course:c1");
  const second = await lmsFolderId("owner-a", "google_classroom", "course:c1");
  assert.equal(first, second);
  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(first, await lmsFolderId("owner-b", "google_classroom", "course:c1"));
  assert.notEqual(first, await lmsFolderId("owner-a", "canvas", "course:c1"));
});

test("starting Canvas authorization normalizes the instance URL before contacting the proxy", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(String(input), "/api/reader-lms/connections/canvas/authorize");
    assert.equal(init?.method, "POST");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer account-token");
    assert.equal(new Headers(init?.headers).get("Content-Type"), "application/json");
    assert.deepEqual(JSON.parse(String(init?.body)), { instanceUrl: "https://canvas.school.edu" });
    return Response.json({ url: "https://canvas.school.edu/login/oauth2/auth?state=abc" });
  });
  const url = await startLmsAuthorization("account-token", "canvas", "canvas.school.edu");
  assert.equal(url, "https://canvas.school.edu/login/oauth2/auth?state=abc");
  assert.equal(fetch.mock.callCount(), 1);
  await assert.rejects(() => startLmsAuthorization("account-token", "canvas", "http://canvas.school.edu"), /invalid_instance_url/);
  assert.equal(fetch.mock.callCount(), 1);
});

test("sync imports files into provider, course, and nested folders then skips existing files on re-entry", async (t) => {
  const ownerId = crypto.randomUUID();
  let currentTree = tree();
  let downloads = 0;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    if (path === "/api/reader-lms/connections/google_classroom/tree") {
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer sync-token");
      return Response.json(currentTree);
    }
    if (path === "/api/reader-lms/connections/google_classroom/files/f1/download") {
      downloads += 1;
      return new Response(prose, { headers: {
        "Content-Type": "text/plain", "Content-Disposition": 'attachment; filename="Syllabus.txt"',
      } });
    }
    if (path === "/api/reader-lms/connections/google_classroom/files/f2/download") {
      downloads += 1;
      return new Response(prose, { headers: {
        "Content-Type": "text/plain", "Content-Disposition": "attachment; filename*=UTF-8''Second%20Chapter.txt",
      } });
    }
    throw new Error(`Unexpected LMS request: ${path}`);
  });

  const progress: string[] = [];
  const first = await syncLmsProvider("sync-token", ownerId, "google_classroom", {
    onProgress: (event) => progress.push(`${event.phase}:${event.name ?? ""}`),
  });
  assert.deepEqual({
    imported: first.imported, updated: first.updated, skipped: first.skipped,
    failed: first.failed, files: first.files, providerSkipped: first.providerSkipped,
  }, { imported: 2, updated: 0, skipped: 0, failed: 0, files: 2, providerSkipped: 4 });
  assert.ok(progress.includes("download:Syllabus.txt"));
  assert.equal(downloads, 2);

  const folders = await listFolders();
  const byName = new Map(folders.map((folder) => [folder.name, folder]));
  const root = byName.get("Google Classroom")!;
  const course = byName.get("Biology")!;
  const nested = byName.get("Labs")!;
  assert.equal(root.parentId, undefined);
  assert.equal(root.id, await lmsFolderId(ownerId, "google_classroom", "root"));
  assert.equal(course.parentId, root.id);
  assert.equal(nested.parentId, course.id);
  assert.equal(folders.length, 3);

  const books = await listBooks();
  assert.equal(books.length, 2);
  const syllabus = books.find((book) => book.sourceIdentifier === "lms:google_classroom:file:f1")!;
  const second = books.find((book) => book.sourceIdentifier === "lms:google_classroom:file:f2")!;
  assert.equal(syllabus.title, "Syllabus");
  assert.equal(syllabus.sourceName, "Syllabus.txt");
  assert.equal(syllabus.parentId, nested.id);
  assert.equal(syllabus.blocks[0].text, prose);
  assert.equal(second.title, "Second Chapter");
  assert.equal(second.sourceName, "Second Chapter.txt");
  assert.equal(second.parentId, course.id);

  const repeat = await syncLmsProvider("sync-token", ownerId, "google_classroom");
  assert.equal(repeat.imported, 0);
  assert.equal(repeat.skipped, 2);
  assert.equal(downloads, 2);

  currentTree = tree([
    { key: "file:f1", name: "Syllabus.txt", mimeType: "text/plain", size: prose.length, folderKey: "course:c1", downloadId: "f1" },
    { key: "file:f2", name: "Second.txt", mimeType: "text/plain", size: prose.length, folderKey: "course:c1", downloadId: "f2" },
  ]);
  const moved = await syncLmsProvider("sync-token", ownerId, "google_classroom");
  assert.equal(moved.updated, 1);
  assert.equal(moved.skipped, 2);
  assert.equal((await listBooks()).find((book) => book.sourceIdentifier === "lms:google_classroom:file:f1")?.parentId, course.id);
});

test("Google Drive files import under the Google Drive provider root", async (t) => {
  const ownerId = crypto.randomUUID();
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const path = String(input);
    if (path === "/api/reader-lms/connections/google_drive/tree") {
      return Response.json(tree([
        { key: "file:fd1", name: "Syllabus.txt", mimeType: "text/plain", size: prose.length, folderKey: "drive:folder1", downloadId: "fd1" },
      ], [
        { key: "root", name: "Google Drive", parentKey: null },
        { key: "drive:folder1", name: "Course Uploads", parentKey: "root" },
      ], "google_drive"));
    }
    if (path === "/api/reader-lms/connections/google_drive/files/fd1/download") {
      return new Response(prose, { headers: { "Content-Type": "text/plain", "Content-Disposition": 'attachment; filename="Syllabus.txt"' } });
    }
    throw new Error(`Unexpected LMS request: ${path}`);
  });
  const result = await syncLmsProvider("token", ownerId, "google_drive");
  assert.equal(result.imported, 1);
  const folders = await listFolders();
  const root = folders.find((folder) => folder.name === "Google Drive")!;
  const watched = folders.find((folder) => folder.name === "Course Uploads")!;
  assert.equal(root.parentId, undefined);
  assert.equal(watched.parentId, root.id);
  const book = (await listBooks())[0];
  assert.equal(book.sourceIdentifier, "lms:google_drive:file:fd1");
  assert.equal(book.parentId, watched.id);
});

test("individual Drive files sit at the Google Drive root and update when changed", async (t) => {
  const ownerId = crypto.randomUUID();
  let updatedAt = "2026-01-01T00:00:00Z";
  let body = prose;
  let downloads = 0;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const path = String(input);
    if (path === "/api/reader-lms/connections/google_drive/tree") {
      return Response.json(tree([
        { key: "file:single", name: "Single.txt", mimeType: "text/plain", size: body.length,
          folderKey: "root", downloadId: "single", updatedAt },
      ], [
        { key: "root", name: "Google Drive", parentKey: null },
      ], "google_drive"));
    }
    if (path === "/api/reader-lms/connections/google_drive/files/single/download") {
      downloads += 1;
      return new Response(body, { headers: { "Content-Type": "text/plain" } });
    }
    throw new Error(`Unexpected LMS request: ${path}`);
  });
  const first = await syncLmsProvider("token", ownerId, "google_drive");
  assert.equal(first.imported, 1);
  const root = (await listFolders()).find((folder) => folder.name === "Google Drive")!;
  const imported = (await listBooks())[0];
  assert.equal(imported.parentId, root.id);
  assert.equal(imported.blocks[0].text, prose);
  await saveBook({
    ...imported,
    position: { blockIndex: 0, offsetSeconds: 15, speed: 1.25, updatedAt: imported.updatedAt },
  });
  const repeat = await syncLmsProvider("token", ownerId, "google_drive");
  assert.equal(repeat.imported, 0);
  assert.equal(repeat.updated, 0);
  assert.equal(downloads, 1);

  updatedAt = "2026-02-01T00:00:00Z";
  body = "Updated course reading with new material that should replace the existing document.";
  const changed = await syncLmsProvider("token", ownerId, "google_drive");
  assert.equal(changed.imported, 0);
  assert.equal(changed.updated, 1);
  assert.equal(downloads, 2);
  const updated = (await listBooks())[0];
  assert.equal(updated.id, imported.id);
  assert.equal(updated.sourceIdentifier, "lms:google_drive:file:single");
  assert.equal(updated.blocks[0].text, body);
  assert.equal(updated.position.speed, 1.25);
});

test("Drive sync exposes file import, update, and failure hooks", async (t) => {
  const ownerId = crypto.randomUUID();
  let updatedAt = "2026-01-01T00:00:00Z";
  let body = prose;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const path = String(input);
    if (path === "/api/reader-lms/connections/google_drive/tree") {
      return Response.json(tree([
        { key: "file:good", name: "Good.txt", mimeType: "text/plain", size: body.length,
          folderKey: "root", downloadId: "good", updatedAt },
        { key: "file:bad", name: "Bad.pdf", mimeType: "application/pdf", size: 10,
          folderKey: "root", downloadId: "bad", updatedAt },
      ], [{ key: "root", name: "Google Drive", parentKey: null }], "google_drive"));
    }
    if (path.endsWith("/files/good/download")) {
      return new Response(body, { headers: { "Content-Type": "text/plain" } });
    }
    if (path.endsWith("/files/bad/download")) {
      return Response.json({ error: "provider_not_found" }, { status: 404 });
    }
    throw new Error(`Unexpected LMS request: ${path}`);
  });

  const events: Array<{ kind: string; code?: string; stage?: string; bookId?: string }> = [];
  const first = await syncLmsProvider("token", ownerId, "google_drive", {
    onFile: (event) => events.push({ kind: event.kind, code: event.errorCode,
      stage: event.errorStage, bookId: event.book?.id }),
  });
  assert.equal(first.imported, 1);
  assert.equal(first.failed, 1);
  assert.deepEqual(events.map((event) => event.kind), ["imported", "failed"]);
  assert.match(events[0].bookId ?? "", /^[0-9a-f-]{36}$/);
  assert.equal(events[1].code, "provider_not_found");
  assert.equal(events[1].stage, "download");

  events.length = 0;
  updatedAt = "2026-02-01T00:00:00Z";
  body = "Updated file content that should replace the previous Drive reading document.";
  const second = await syncLmsProvider("token", ownerId, "google_drive", {
    onFile: (event) => events.push({ kind: event.kind, code: event.errorCode,
      stage: event.errorStage, bookId: event.book?.id }),
  });
  assert.equal(second.updated, 1);
  assert.deepEqual(events.filter((event) => event.kind === "updated").map((event) => event.bookId), [events[0].bookId]);
});

test("picker-selected Drive files import together without listing the full tree", async (t) => {
  const ownerId = crypto.randomUUID();
  const downloads: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const path = String(input);
    const match = path.match(/\/connections\/google_drive\/files\/([^/]+)\/download$/);
    if (match) {
      downloads.push(match[1]);
      return new Response(prose, { headers: {
        "Content-Type": "text/plain", "Content-Disposition": `attachment; filename="${match[1]}.txt"`,
      } });
    }
    throw new Error(`Unexpected LMS request: ${path}`);
  });
  const files: LmsFile[] = [
    { key: "file:one", name: "One.txt", mimeType: "text/plain", size: prose.length, folderKey: "root", downloadId: "one" },
    { key: "file:two", name: "Two.txt", mimeType: "text/plain", size: prose.length, folderKey: "root", downloadId: "two" },
  ];
  const result = await syncLmsProvider("token", ownerId, "google_drive", { selectedFiles: files });
  assert.equal(result.imported, 2);
  assert.deepEqual(downloads, ["one", "two"]);
  const root = (await listFolders()).find((folder) => folder.name === "Google Drive")!;
  const books = await listBooks();
  assert.equal(books.length, 2);
  assert.ok(books.every((book) => book.parentId === root.id));
  assert.deepEqual(new Set(books.map((book) => book.sourceIdentifier)), new Set([
    "lms:google_drive:file:one", "lms:google_drive:file:two",
  ]));
});

test("a failed LMS download does not stop other files, and a Canvas tree uses its provider root", async (t) => {
  const ownerId = crypto.randomUUID();
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const path = String(input);
    if (path === "/api/reader-lms/connections/canvas/tree") {
      return Response.json(tree([
        { key: "file:1", name: "Missing.txt", mimeType: "text/plain", size: 10, folderKey: "course:1", downloadId: "1" },
        { key: "file:2", name: "Reading.txt", mimeType: "text/plain", size: prose.length, folderKey: "course:1", downloadId: "2" },
      ], [
        { key: "root", name: "Canvas LMS", parentKey: null },
        { key: "course:1", name: "History", parentKey: "root" },
      ], "canvas"));
    }
    if (path === "/api/reader-lms/connections/canvas/files/1/download") {
      return Response.json({ error: "provider_not_found" }, { status: 404 });
    }
    if (path === "/api/reader-lms/connections/canvas/files/2/download") {
      return new Response(prose, { headers: { "Content-Type": "text/plain" } });
    }
    throw new Error(`Unexpected LMS request: ${path}`);
  });
  const result = await syncLmsProvider("token", ownerId, "canvas");
  assert.equal(result.imported, 1);
  assert.equal(result.failed, 1);
  assert.equal(result.failures.has("1"), true);
  assert.equal(result.savedIds.has("1"), false);
  assert.equal(result.savedIds.has("2"), true);
  const folders = await listFolders();
  assert.equal(folders.find((folder) => folder.name === "Canvas LMS")?.parentId, undefined);
  const book = (await listBooks())[0];
  assert.equal(book.title, "Reading");
  assert.equal(book.sourceIdentifier, "lms:canvas:file:2");
  assert.equal(book.parentId, folders.find((folder) => folder.name === "History")?.id);
});
