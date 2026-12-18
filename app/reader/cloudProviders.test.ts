import assert from "node:assert/strict";
import { afterEach, before, test } from "node:test";
import { indexedDB as fakeIndexedDB } from "fake-indexeddb";
import { MAX_IMPORT_BYTES } from "./importFormats";
import { dropboxChooserOptions, parseDropboxChooserFiles } from "./dropboxChooser";
import {
  buildOneDrivePickerConfig,
  classifyOneDriveAccountType,
  classifyOneDriveError,
  normalizeSharePointResource,
  ONEDRIVE_CONSUMER_AUTHORITY,
  ONEDRIVE_CONSUMER_TENANT_ID,
  oneDriveAuthority,
  parseOneDriveSelectionItems,
  validOneDriveConsumerEndpoint,
  validateOneDriveDriveWebUrl,
} from "./oneDrivePicker";
import {
  lmsImportErrorMessage,
  registerDropboxSelection,
  registerOneDriveSelection,
  registerOneDriveSession,
  syncLmsProvider,
  type DropboxSelectionInput,
} from "./lms";
import { listBooks, listFolders, removeBook, removeFolder } from "./storage";

before(() => { Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: fakeIndexedDB }); });
afterEach(async () => {
  for (const book of await listBooks()) await removeBook(book.id);
  for (const folder of await listFolders()) await removeFolder(folder.id);
});

const prose = "This cloud document contains enough readable text to import into the FreeReader library.";

test("Dropbox chooser requests direct multi-file links restricted to supported documents", () => {
  const options = dropboxChooserOptions(() => undefined, () => undefined);
  assert.equal(options.linkType, "direct");
  assert.equal(options.multiselect, true);
  assert.equal(options.folderselect, false);
  assert.equal(options.sizeLimit, MAX_IMPORT_BYTES);
  for (const extension of [".pdf", ".epub", ".docx", ".txt", ".html", ".md"]) {
    assert.ok(options.extensions.includes(extension), extension);
  }
  assert.ok(!options.extensions.includes(".png"));
});

test("Dropbox chooser response filtering preserves original filenames and rejects unsafe or unsupported items", () => {
  const items = parseDropboxChooserFiles([
    { id: "id:good", name: "Lecture Notes.pdf", bytes: 100, link: "https://dl.dropboxusercontent.com/1/view/good?rlkey=x" },
    { id: "id:folder", name: "Folder", bytes: 0, link: "https://dl.dropboxusercontent.com/folder", isDir: true },
    { id: "id:image", name: "cover.png", bytes: 100, link: "https://dl.dropboxusercontent.com/image" },
    { id: "id:large", name: "Huge.pdf", bytes: MAX_IMPORT_BYTES + 1, link: "https://dl.dropboxusercontent.com/large" },
    { id: "id:evil", name: "Evil.txt", bytes: 10, link: "https://evil.example/file.txt" },
    { id: "id:good", name: "Duplicate.pdf", bytes: 100, link: "https://dl.dropboxusercontent.com/duplicate" },
  ]);
  assert.deepEqual(items.map((item) => item.name), ["Lecture Notes.pdf"]);
  assert.equal(items[0].size, 100);
  assert.match(items[0].link, /^https:\/\/dl\.dropboxusercontent\.com\//);
  assert.throws(() => parseDropboxChooserFiles([
    { id: "id:image", name: "cover.png", bytes: 100, link: "https://dl.dropboxusercontent.com/image" },
  ]), /no_supported_files|No supported Dropbox/);
});

test("OneDrive account classification and authority distinguish personal and organizational accounts", () => {
  assert.equal(classifyOneDriveAccountType(ONEDRIVE_CONSUMER_TENANT_ID), "personal");
  assert.equal(classifyOneDriveAccountType("11111111-1111-1111-1111-111111111111"), "organization");
  assert.equal(oneDriveAuthority("personal"), ONEDRIVE_CONSUMER_AUTHORITY);
  assert.equal(
    oneDriveAuthority("organization", "11111111-1111-1111-1111-111111111111"),
    "https://login.microsoftonline.com/11111111-1111-1111-1111-111111111111",
  );
  assert.equal(oneDriveAuthority("organization"), "https://login.microsoftonline.com/organizations");
  assert.equal(validateOneDriveDriveWebUrl("https://contoso-my.sharepoint.com/personal/user_contoso_com/Documents").origin,
    "https://contoso-my.sharepoint.com");
  assert.throws(() => validateOneDriveDriveWebUrl("https://evil.example/personal/user"), /invalid drive address/);
});

test("OneDrive picker configuration uses File Picker v8 messaging and supported document filters", () => {
  const config = buildOneDrivePickerConfig({ origin: "https://www.freereader.io", channelId: "channel-1" });
  assert.equal(config.sdk, "8.0");
  assert.deepEqual(config.authentication, {});
  assert.deepEqual(config.messaging, { origin: "https://www.freereader.io", channelId: "channel-1" });
  assert.deepEqual(config.selection, { mode: "multiple", enablePersistence: true });
  assert.equal(config.commands.pick.action, "select");
  assert.ok(config.entry.oneDrive.files);
  assert.equal(config.typesAndSources.mode, "files");
  assert.ok(config.typesAndSources.filters.includes(".pdf"));
  assert.ok(config.typesAndSources.filters.includes(".docx"));
  assert.ok(config.typesAndSources.filters.includes(".md"));
  assert.ok(!config.typesAndSources.filters.includes(".png"));
  assert.ok(config.typesAndSources.locations.oneDrive);
  assert.equal(config.typesAndSources.pivots.oneDrive, true);
  assert.equal(config.typesAndSources.pivots.site, false);
});

test("OneDrive selection parsing keeps metadata, validates endpoints, and rejects unsupported or oversized files", () => {
  const baseItem = {
    id: "item-1",
    name: "Handbook.PDF",
    size: 2048,
    parentReference: { driveId: "drive-1" },
    "@sharePoint.endpoint": "https://onedrive.live.com",
  };
  const personal = parseOneDriveSelectionItems("personal", [baseItem, { ...baseItem, id: "folder", folder: {} }]);
  assert.deepEqual(personal, [{
    id: "item-1", driveId: "drive-1", endpoint: "https://onedrive.live.com",
    name: "Handbook.PDF", size: 2048,
  }]);
  const organization = parseOneDriveSelectionItems("organization", [{
    ...baseItem, "@sharePoint.endpoint": "https://ignore.example",
  }]);
  assert.equal(organization[0].endpoint, undefined);
  const fallback = parseOneDriveSelectionItems("personal", [{
    ...baseItem, "@sharePoint.endpoint": "https://evil.example",
  }]);
  assert.equal(fallback[0].endpoint, "https://api.onedrive.com/v1.0");
  assert.equal(validOneDriveConsumerEndpoint("https://api.onedrive.com/v1.0/?x=1"), "https://api.onedrive.com/v1.0");
  assert.equal(validOneDriveConsumerEndpoint(undefined), "https://api.onedrive.com/v1.0");
  assert.throws(() => parseOneDriveSelectionItems("personal", [
    { ...baseItem, name: "photo.png" },
  ]), /No supported OneDrive/);
  assert.throws(() => parseOneDriveSelectionItems("personal", [
    { ...baseItem, size: MAX_IMPORT_BYTES + 1 },
  ]), /100 MB/);
});

test("OneDrive SharePoint resource validation rejects arbitrary token destinations", () => {
  assert.equal(
    normalizeSharePointResource("https://contoso-my.sharepoint.com/", "https://contoso-my.sharepoint.com"),
    "https://contoso-my.sharepoint.com",
  );
  assert.equal(
    normalizeSharePointResource("https://contoso.sharepoint.com/sites/team", "https://contoso-my.sharepoint.com"),
    "https://contoso.sharepoint.com/sites/team",
  );
  for (const value of ["https://evil.example", "http://contoso.sharepoint.com", "https://contoso.sharepoint.com/?x=1"]) {
    assert.throws(() => normalizeSharePointResource(value, "https://contoso-my.sharepoint.com"), /invalid SharePoint token resource/);
  }
});

test("OneDrive error classification handles cancellation, popup blocking, consent, and permissions", () => {
  assert.equal(classifyOneDriveError({ errorCode: "user_cancelled", message: "User cancelled" }).code, "cancelled");
  assert.equal(classifyOneDriveError({ errorCode: "popup_window_error", message: "Popup window blocked" }).code, "popup_blocked");
  assert.equal(classifyOneDriveError({ errorCode: "server_error", message: "AADSTS65001: admin consent required" }).code, "admin_consent_required");
  assert.equal(classifyOneDriveError({ errorCode: "access_denied", message: "Consent denied" }).code, "permission_denied");
  assert.equal(classifyOneDriveError({ errorCode: "login_required", message: "interaction_required" }).code, "session_expired");
});

test("cloud selection API clients authenticate and validate provider responses", async (t) => {
  const calls: { path: string; method?: string; body: unknown }[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer reader-token");
    calls.push({ path, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (path === "/api/reader-lms/connections/dropbox/selection") {
      return Response.json({ connection: { provider: "dropbox", connected: true, status: "connected" } });
    }
    if (path === "/api/reader-lms/connections/onedrive/session") {
      return Response.json({ connection: { provider: "onedrive", connected: true, status: "connected" } });
    }
    if (path === "/api/reader-lms/connections/onedrive/selection") {
      return Response.json({ connection: { provider: "onedrive", connected: true, status: "connected" } });
    }
    throw new Error(`Unexpected request: ${path}`);
  });
  const dropbox = await registerDropboxSelection("reader-token", [{
    id: "id:1", name: "Notes.txt", size: 10, link: "https://dl.dropboxusercontent.com/notes",
  } satisfies DropboxSelectionInput]);
  assert.equal(dropbox.provider, "dropbox");
  await registerOneDriveSession("reader-token", {
    accountType: "organization", accountLabel: "staff@contoso.com", accessToken: "token", expiresIn: 3600,
  });
  await registerOneDriveSelection("reader-token", {
    items: [{ id: "i", driveId: "d", name: "Notes.pdf", size: 10 }], accessToken: "fresh-token", expiresIn: 3500,
  });
  assert.deepEqual(calls.map((call) => [call.path, call.method]), [
    ["/api/reader-lms/connections/dropbox/selection", "POST"],
    ["/api/reader-lms/connections/onedrive/session", "POST"],
    ["/api/reader-lms/connections/onedrive/selection", "POST"],
  ]);
  assert.equal((calls[0].body as { items: unknown[] }).items.length, 1);
  assert.equal((calls[1].body as { accountType: string }).accountType, "organization");
  assert.equal((calls[2].body as { accessToken: string }).accessToken, "fresh-token");
  assert.match(lmsImportErrorMessage("dropbox", "link_expired"), /expired/);
  assert.match(lmsImportErrorMessage("onedrive", "reconnect_required"), /session expired/);

  t.mock.method(globalThis, "fetch", async () => Response.json({ connection: { provider: "google_drive" } }));
  await assert.rejects(() => registerDropboxSelection("reader-token", []), /invalid_lms_tree/);
});

test("Dropbox files import through the shared ingestion pipeline under the Dropbox root folder", async (t) => {
  const ownerId = crypto.randomUUID();
  const dropboxId = "a".repeat(64);
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const path = String(input);
    if (path === "/api/reader-lms/connections/dropbox/tree") {
      return Response.json({
        provider: "dropbox",
        label: "Dropbox",
        folders: [{ key: "root", name: "Dropbox", parentKey: null }],
        files: [{
          key: `file:${dropboxId}`, name: "Dropbox Notes.txt", mimeType: "text/plain",
          size: prose.length, folderKey: "root", downloadId: dropboxId,
        }],
        counts: { folders: 1, files: 1, skipped: 0 },
      });
    }
    if (path === `/api/reader-lms/connections/dropbox/files/${dropboxId}/download`) {
      return new Response(prose, {
        headers: { "Content-Type": "text/plain", "Content-Disposition": 'attachment; filename="Dropbox Notes.txt"' },
      });
    }
    throw new Error(`Unexpected Dropbox request: ${path}`);
  });
  const result = await syncLmsProvider("reader-token", ownerId, "dropbox");
  assert.equal(result.imported, 1);
  const book = (await listBooks())[0];
  assert.equal(book.sourceIdentifier, `lms:dropbox:file:${dropboxId}`);
  assert.equal(book.sourceName, "Dropbox Notes.txt");
  assert.equal(book.driveOwnerId, ownerId);
  const folder = (await listFolders()).find((item) => item.name === "Dropbox")!;
  assert.equal(folder.driveOwnerId, ownerId);
  assert.equal(book.parentId, folder.id);
});

test("OneDrive partial download failures keep successfully imported documents", async (t) => {
  const ownerId = crypto.randomUUID();
  const goodId = "b".repeat(64);
  const badId = "c".repeat(64);
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const path = String(input);
    if (path === "/api/reader-lms/connections/onedrive/tree") {
      return Response.json({
        provider: "onedrive",
        label: "Microsoft OneDrive",
        folders: [{ key: "root", name: "Microsoft OneDrive", parentKey: null }],
        files: [
          { key: `file:${goodId}`, name: "OneDrive Good.txt", mimeType: "text/plain", size: prose.length,
            folderKey: "root", downloadId: goodId },
          { key: `file:${badId}`, name: "OneDrive Bad.txt", mimeType: "text/plain", size: prose.length,
            folderKey: "root", downloadId: badId },
        ],
        counts: { folders: 1, files: 2, skipped: 0 },
      });
    }
    if (path === `/api/reader-lms/connections/onedrive/files/${goodId}/download`) {
      return new Response(prose, {
        headers: { "Content-Type": "text/plain", "Content-Disposition": 'attachment; filename="OneDrive Good.txt"' },
      });
    }
    if (path === `/api/reader-lms/connections/onedrive/files/${badId}/download`) {
      return Response.json({ error: "download_failed" }, { status: 503 });
    }
    throw new Error(`Unexpected OneDrive request: ${path}`);
  });
  const result = await syncLmsProvider("reader-token", ownerId, "onedrive");
  assert.equal(result.imported, 1);
  assert.equal(result.failed, 1);
  assert.equal(result.failures.get(badId), "download_failed");
  const stored = await listBooks();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].sourceIdentifier, `lms:onedrive:file:${goodId}`);
  assert.equal(stored[0].driveOwnerId, ownerId);
});
