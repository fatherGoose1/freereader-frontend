import { test, expect, type Page } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const text = "Cloud Notes\n\nThis document was imported from cloud storage with enough readable text for the FreeReader library.";
const CLIENT_ID = "11111111-1111-1111-1111-111111111111";
const CONSUMER_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad";
const ORG_TENANT = "22222222-2222-2222-2222-222222222222";

async function setupReader(page: Page) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  test.skip(!url, "Requires a configured Supabase browser client");
  const user = { id: "88888888-8888-4888-8888-888888888888", email: "reader@example.org", aud: "authenticated",
    role: "authenticated", app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {} };
  const session = { user, access_token: "cloud-test", refresh_token: "refresh", token_type: "bearer",
    expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 };
  await page.addInitScript(({ key, session }) => {
    localStorage.setItem(key, JSON.stringify(session));
    localStorage.setItem(`freereader-first-login-gold:${session.user.id}`, "shown");
  }, { key: `sb-${new URL(url!).hostname.split(".")[0]}-auth-token`, session });
  await page.route("**/auth/v1/user", (route) => route.fulfill({ json: user }));
  await page.route("**/api/reader-usage**", (route) => route.fulfill({ json: { plan: "free" } }));
  await page.route("**/api/v1/freereader/usage/**", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/telemetry", (route) => route.fulfill({ status: 202, json: {} }));
  await page.route("**/api/reader-feeds/inbox", (route) => route.fulfill({ json: { sources: [], items: [] } }));
  await page.goto("/reader/audiobooks");
}

function connectionResponse(available: { dropbox?: boolean; onedrive?: boolean }, connections: unknown[]) {
  return {
    connections,
    available: {
      google_classroom: false,
      canvas: false,
      google_drive: false,
      dropbox: available.dropbox ?? false,
      onedrive: available.onedrive ?? false,
    },
    dropboxAppKey: available.dropbox ? "testdropboxkey" : null,
    oneDriveClientId: available.onedrive ? CLIENT_ID : null,
    canvasDefaultUrl: null,
  };
}

test("Dropbox chooser imports multiple files, reports partial failures, and handles cancellation", async ({ page }) => {
  await setupReader(page);
  await page.route("https://www.dropbox.com/static/api/2/dropins.js", (route) => route.fulfill({
    contentType: "application/javascript",
    headers: { "Access-Control-Allow-Origin": "*" },
    body: `window.Dropbox = {
      isBrowserSupported: function () { return true; },
      choose: function (options) {
        window.__dropboxChooseOptions = {
          linkType: options.linkType, multiselect: options.multiselect,
          folderselect: options.folderselect, extensions: options.extensions, sizeLimit: options.sizeLimit
        };
        var mode = window.__dropboxChooserMode || "success";
        setTimeout(function () {
          if (mode === "cancel") { options.cancel && options.cancel(); return; }
          if (mode === "unsupported") {
            options.success([{ id: "id:png", name: "cover.png", bytes: 5, link: "https://dl.dropboxusercontent.com/cover.png" }]);
            return;
          }
          options.success([
            { id: "id:good", name: "Cloud Notes.txt", bytes: ${text.length}, link: "https://dl.dropboxusercontent.com/1/view/good" },
            { id: "id:broken", name: "Broken Notes.txt", bytes: 12, link: "https://dl.dropboxusercontent.com/1/view/broken" }
          ]);
        }, 0);
      }
    };`,
  }));
  let connection: Record<string, unknown> | null = null;
  let dropboxFiles: { id: string; downloadId: string; name: string; size: number }[] = [];
  await page.route("**/api/reader-lms/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/connections")) {
      return route.fulfill({ json: connectionResponse({ dropbox: true }, connection ? [connection] : []) });
    }
    if (path.endsWith("/connections/dropbox/selection")) {
      const body = request.postDataJSON() as { items: { id: string; name: string; size: number }[] };
      dropboxFiles = body.items.map((item, index) => ({
        id: item.id, name: item.name, size: item.size,
        downloadId: (index === 0 ? "a" : "b").repeat(64),
      }));
      connection = {
        provider: "dropbox", providerLabel: "Dropbox", connected: true, status: "connected", accountLabel: "Dropbox",
        watchedFileIds: dropboxFiles.map((file) => file.downloadId),
        watchedFiles: dropboxFiles.map((file) => ({
          id: file.downloadId, name: file.name, mimeType: "text/plain", size: file.size, updatedAt: null,
        })),
      };
      return route.fulfill({ json: { connection } });
    }
    if (path.endsWith("/connections/dropbox/tree")) {
      return route.fulfill({ json: {
        provider: "dropbox", label: "Dropbox",
        folders: [{ key: "root", name: "Dropbox", parentKey: null }],
        files: dropboxFiles.map((file) => ({
          key: `file:${file.downloadId}`, name: file.name, mimeType: "text/plain", size: file.size,
          folderKey: "root", downloadId: file.downloadId, updatedAt: null,
        })),
        counts: { folders: 1, files: dropboxFiles.length, skipped: 0 },
      } });
    }
    if (path.includes("/connections/dropbox/files/") && path.endsWith("/download")) {
      const downloadId = path.split("/").at(-2);
      const file = dropboxFiles.find((item) => item.downloadId === downloadId);
      if (!file || file.name.startsWith("Broken")) {
        return route.fulfill({ status: 503, json: { error: "download_failed" } });
      }
      return route.fulfill({
        contentType: "text/plain",
        headers: { "Content-Disposition": `attachment; filename="${file.name}"` },
        body: text,
      });
    }
    if (path.endsWith("/connections/dropbox")) {
      connection = null;
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 404, json: { error: "not_found" } });
  });

  await page.getByLabel("Add to your library").getByRole("button", { name: /Dropbox/ }).click();
  const dialog = page.getByRole("dialog", { name: "Dropbox" });
  const choose = dialog.getByRole("button", { name: "Choose files" });
  await expect(choose).toBeEnabled();
  await choose.click();
  await expect(dialog.getByRole("alert")).toContainText("Couldn't download a Dropbox file");
  await expect(dialog.getByText("Cloud Notes.txt")).toBeVisible();
  await expect(dialog.getByText("Broken Notes.txt")).toBeVisible();
  const goodRow = dialog.locator("div").filter({ hasText: "Cloud Notes.txt" }).last();
  await expect(goodRow.getByText("Synced")).toBeVisible();
  const options = await page.evaluate(() => (window as unknown as { __dropboxChooseOptions: Record<string, unknown> }).__dropboxChooseOptions);
  expect(options.linkType).toBe("direct");
  expect(options.multiselect).toBe(true);
  expect(options.folderselect).toBe(false);
  expect(options.sizeLimit).toBe(100_000_000);
  expect(options.extensions).toEqual(expect.arrayContaining([".pdf", ".epub", ".docx", ".txt", ".html", ".md"]));
  expect(options.extensions).not.toContain(".png");
  await dialog.getByRole("button", { name: "Done" }).click();
  await page.getByLabel("Folders", { exact: true }).getByRole("button", { name: /Dropbox/ }).click();
  await expect(page.locator("article").filter({ hasText: "Cloud Notes" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Notifications/ })).toHaveAccessibleName("Notifications");

  await page.getByLabel("Add to your library").getByRole("button", { name: /Dropbox/ }).click();
  const reopen = page.getByRole("dialog", { name: "Dropbox" });
  await page.evaluate(() => { (window as unknown as { __dropboxChooserMode: string }).__dropboxChooserMode = "cancel"; });
  await reopen.getByRole("button", { name: "Choose files" }).click();
  await expect(reopen.getByRole("status")).toContainText("Dropbox file selection was cancelled.");
  await page.evaluate(() => { (window as unknown as { __dropboxChooserMode: string }).__dropboxChooserMode = "unsupported"; });
  await reopen.getByRole("button", { name: "Choose files" }).click();
  await expect(reopen.getByRole("alert")).toContainText("No supported Dropbox files were selected.");
});

async function mockMicrosoftAuth(page: Page, accountType: "personal" | "organization") {
  const tenant = accountType === "personal" ? CONSUMER_TENANT : ORG_TENANT;
  let authorize: { nonce?: string; clientId?: string; redirectUri?: string; state?: string; scope?: string } = {};
  const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const context = page.context();
  await context.route("https://login.microsoftonline.com/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith(".well-known/openid-configuration")) {
      const authority = url.pathname.split("/")[1] || "common";
      return route.fulfill({ json: {
        issuer: `https://login.microsoftonline.com/${authority}/v2.0`,
        authorization_endpoint: `https://login.microsoftonline.com/${authority}/oauth2/v2.0/authorize`,
        token_endpoint: `https://login.microsoftonline.com/${authority}/oauth2/v2.0/token`,
        end_session_endpoint: `https://login.microsoftonline.com/${authority}/oauth2/v2.0/logout`,
        jwks_uri: `https://login.microsoftonline.com/${authority}/discovery/v2.0/keys`,
        response_modes_supported: ["query", "fragment", "form_post"],
        response_types_supported: ["code"],
        subject_types_supported: ["pairwise"],
        id_token_signing_alg_values_supported: ["RS256"],
        scopes_supported: ["openid", "profile", "email", "offline_access"],
        token_endpoint_auth_methods_supported: ["none"],
        claims_supported: ["aud", "iss", "iat", "exp", "nbf", "nonce", "sub", "tid", "ver", "preferred_username", "name"],
        code_challenge_methods_supported: ["S256"],
      } });
    }
    if (url.pathname.includes("/oauth2/v2.0/authorize")) {
      const query = url.searchParams;
      authorize = {
        nonce: query.get("nonce") ?? undefined,
        clientId: query.get("client_id") ?? undefined,
        redirectUri: query.get("redirect_uri") ?? undefined,
        state: query.get("state") ?? undefined,
        scope: query.get("scope") ?? undefined,
      };
      const redirectUri = authorize.redirectUri ?? "";
      const responseMode = query.get("response_mode") ?? "fragment";
      const response = new URLSearchParams({ code: "mock-code", state: authorize.state ?? "" }).toString();
      const target = responseMode === "query" ? `${redirectUri}?${response}` : `${redirectUri}#${response}`;
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><script>window.location.replace(${JSON.stringify(target)});</script>`,
      });
    }
    if (url.pathname.includes("/oauth2/v2.0/token")) {
      const form = new URLSearchParams(request.postData() ?? "");
      const requestedScope = form.get("scope") ?? authorize.scope ?? "openid profile email";
      const now = Math.floor(Date.now() / 1000);
      const idToken = `${b64url({ alg: "none", typ: "JWT" })}.${b64url({
        aud: authorize.clientId ?? CLIENT_ID,
        iss: `https://login.microsoftonline.com/${tenant}/v2.0`,
        iat: now, nbf: now, exp: now + 3600, auth_time: now,
        nonce: authorize.nonce,
        oid: "mock-oid", sub: "mock-sub", tid: tenant, ver: "2.0",
        preferred_username: accountType === "personal" ? "reader@outlook.com" : "staff@contoso.com",
        name: accountType === "personal" ? "Personal Reader" : "Work Reader",
      })}.`;
      const clientInfo = Buffer.from(JSON.stringify({ uid: "mock-uid", utid: tenant })).toString("base64url");
      const accessScope = requestedScope.includes("graph.microsoft.com") ? "https://graph.microsoft.com/Files.Read"
        : requestedScope.includes("sharepoint.com") ? `https://contoso-my.sharepoint.com/.default`
          : "OneDrive.ReadOnly";
      const accessToken = accessScope.includes("graph.microsoft.com") ? "mock-graph-token"
        : accessScope.includes("sharepoint.com") ? "mock-sharepoint-token"
          : "mock-onedrive-token";
      return route.fulfill({ json: {
        token_type: "Bearer", expires_in: 3600, scope: accessScope,
        access_token: accessToken, refresh_token: "mock-refresh-token",
        id_token: idToken, client_info: clientInfo,
      } });
    }
    return route.abort();
  });
  await context.route("https://graph.microsoft.com/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/me/drive")) {
      return route.fulfill({ json: { webUrl: "https://contoso-my.sharepoint.com/personal/staff_contoso_com/Documents" } });
    }
    return route.fulfill({ status: 404, json: { error: "notFound" } });
  });
  await context.route("https://onedrive.live.com/**", (route) => route.fulfill({
    contentType: "text/html",
    body: oneDrivePickerHtml("OneDrive Cloud.txt", { driveId: "drive-1", itemId: "item-1", endpoint: "https://onedrive.live.com" }),
  }));
  await context.route("https://contoso-my.sharepoint.com/**", (route) => route.fulfill({
    contentType: "text/html",
    body: oneDrivePickerHtml("SharePoint Cloud.txt", { driveId: "drive-2", itemId: "item-2" }),
  }));
}

function oneDrivePickerHtml(name: string, item: { driveId: string; itemId: string; endpoint?: string }) {
  const size = text.length;
  const selected = {
    id: item.itemId, name, size,
    parentReference: { driveId: item.driveId },
    ...(item.endpoint ? { "@sharePoint.endpoint": item.endpoint } : {}),
  };
  return `<!doctype html><script>
    (function () {
      var params = new URLSearchParams(location.search);
      var config = JSON.parse(params.get("filePicker"));
      var resource = location.hostname.endsWith("sharepoint.com") ? location.origin : "";
      var origin = config.messaging.origin;
      var channelId = config.messaging.channelId;
      var channel = new MessageChannel();
      var host = channel.port1;
      var port = channel.port2;
      window.opener.postMessage({ type: "initialize", channelId: channelId }, origin, [host]);
      port.onmessage = function (event) {
        var message = event.data;
        if (!message) return;
        if (message.type === "activate") {
          port.postMessage({ type: "notification", data: { notification: "page-loaded" } });
          port.postMessage({ type: "command", id: "auth-1", data: {
            command: "authenticate", type: "SharePoint", resource: resource
          } });
        } else if (message.type === "result" && message.id === "auth-1") {
          if (message.data && message.data.result === "token") {
            port.postMessage({ type: "command", id: "pick-1", data: {
              command: "pick", items: [${JSON.stringify(selected)}]
            } });
          }
        } else if (message.type === "result" && message.id === "pick-1") {
          window.close();
        }
      };
      port.start();
    })();
  </script>`;
}

test("OneDrive picker uses MSAL, picker v8 messaging, and imports the selected document", async ({ page }) => {
  await setupReader(page);
  await mockMicrosoftAuth(page, "personal");
  let connection: Record<string, unknown> | null = null;
  let selectedFile: { downloadId: string; name: string; size: number } | null = null;
  let sessionBody: Record<string, unknown> | null = null;
  let selectionBody: Record<string, unknown> | null = null;
  await page.route("**/api/reader-lms/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/connections")) {
      return route.fulfill({ json: connectionResponse({ onedrive: true }, connection ? [connection] : []) });
    }
    if (path.endsWith("/connections/onedrive/session")) {
      sessionBody = request.postDataJSON() as Record<string, unknown>;
      connection = {
        provider: "onedrive", providerLabel: "Microsoft OneDrive", connected: true, status: "connected",
        accountLabel: "reader@outlook.com", accountType: "personal", watchedFileIds: [], watchedFiles: [],
      };
      return route.fulfill({ json: { connection } });
    }
    if (path.endsWith("/connections/onedrive/selection")) {
      selectionBody = request.postDataJSON() as Record<string, unknown>;
      const items = (selectionBody.items ?? []) as { name: string; size: number }[];
      selectedFile = {
        downloadId: "c".repeat(64), name: items[0]?.name ?? "OneDrive Cloud.txt", size: items[0]?.size ?? text.length,
      };
      connection = {
        ...connection,
        watchedFileIds: [selectedFile.downloadId],
        watchedFiles: [{
          id: selectedFile.downloadId, name: selectedFile.name, mimeType: "text/plain", size: selectedFile.size, updatedAt: null,
        }],
      };
      return route.fulfill({ json: { connection } });
    }
    if (path.endsWith("/connections/onedrive/tree")) {
      return route.fulfill({ json: {
        provider: "onedrive", label: "Microsoft OneDrive",
        folders: [{ key: "root", name: "Microsoft OneDrive", parentKey: null }],
        files: selectedFile ? [{
          key: `file:${selectedFile.downloadId}`, name: selectedFile.name, mimeType: "text/plain",
          size: selectedFile.size, folderKey: "root", downloadId: selectedFile.downloadId, updatedAt: null,
        }] : [],
        counts: { folders: 1, files: selectedFile ? 1 : 0, skipped: 0 },
      } });
    }
    if (path.endsWith(`/connections/onedrive/files/${"c".repeat(64)}/download`)) {
      return route.fulfill({
        contentType: "text/plain",
        headers: { "Content-Disposition": `attachment; filename="${selectedFile?.name ?? "cloud.txt"}"` },
        body: `${(selectedFile?.name ?? "Cloud Notes.txt").replace(/\.txt$/, "")}\n\n${text}`,
      });
    }
    if (path.endsWith("/connections/onedrive")) {
      connection = null;
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ status: 404, json: { error: "not_found" } });
  });

  await page.getByLabel("Add to your library").getByRole("button", { name: /OneDrive/ }).click();
  const dialog = page.getByRole("dialog", { name: "Microsoft OneDrive" });
  await dialog.getByRole("button", { name: "Connect Microsoft OneDrive" }).click();
  await dialog.getByRole("button", { name: "Personal account" }).click();
  await expect(dialog.getByRole("button", { name: "Choose files" })).toBeEnabled({ timeout: 15_000 });
  expect(sessionBody).toMatchObject({ accountType: "personal", accountLabel: "reader@outlook.com", accessToken: "mock-onedrive-token" });
  expect(JSON.stringify(sessionBody)).not.toContain("refresh_token");
  await dialog.getByRole("button", { name: "Choose files" }).click();
  await expect(dialog.getByText("OneDrive Cloud.txt")).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  expect(selectionBody).toMatchObject({
    accessToken: "mock-onedrive-token",
    items: [expect.objectContaining({ id: "item-1", driveId: "drive-1", endpoint: "https://onedrive.live.com", name: "OneDrive Cloud.txt" })],
  });
  await expect(dialog.locator("div").filter({ hasText: "OneDrive Cloud.txt" }).last().getByText("Synced")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await page.getByLabel("Folders", { exact: true }).getByRole("button", { name: /Microsoft OneDrive/ }).click();
  await expect(page.locator("article").filter({ hasText: "OneDrive Cloud" })).toBeVisible();
});

test("OneDrive organizational account uses SharePoint picker and Graph retrieval setup", async ({ page }) => {
  await setupReader(page);
  await mockMicrosoftAuth(page, "organization");
  let connection: Record<string, unknown> | null = null;
  let sessionBody: Record<string, unknown> | null = null;
  let selectedFile: { downloadId: string; name: string; size: number } | null = null;
  await page.route("**/api/reader-lms/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/connections")) {
      return route.fulfill({ json: connectionResponse({ onedrive: true }, connection ? [connection] : []) });
    }
    if (path.endsWith("/connections/onedrive/session")) {
      sessionBody = request.postDataJSON() as Record<string, unknown>;
      connection = {
        provider: "onedrive", providerLabel: "Microsoft OneDrive", connected: true, status: "connected",
        accountLabel: "staff@contoso.com", accountType: "organization", watchedFileIds: [], watchedFiles: [],
      };
      return route.fulfill({ json: { connection } });
    }
    if (path.endsWith("/connections/onedrive/selection")) {
      const body = request.postDataJSON() as { items: { name: string; size: number }[] };
      selectedFile = {
        downloadId: "d".repeat(64), name: body.items[0]?.name ?? "SharePoint Cloud.txt", size: body.items[0]?.size ?? text.length,
      };
      connection = {
        ...connection, watchedFileIds: [selectedFile.downloadId],
        watchedFiles: [{ id: selectedFile.downloadId, name: selectedFile.name, mimeType: "text/plain", size: selectedFile.size, updatedAt: null }],
      };
      return route.fulfill({ json: { connection } });
    }
    if (path.endsWith("/connections/onedrive/tree")) {
      return route.fulfill({ json: {
        provider: "onedrive", label: "Microsoft OneDrive",
        folders: [{ key: "root", name: "Microsoft OneDrive", parentKey: null }],
        files: selectedFile ? [{
          key: `file:${selectedFile.downloadId}`, name: selectedFile.name, mimeType: "text/plain",
          size: selectedFile.size, folderKey: "root", downloadId: selectedFile.downloadId, updatedAt: null,
        }] : [],
        counts: { folders: 1, files: selectedFile ? 1 : 0, skipped: 0 },
      } });
    }
    if (path.endsWith(`/connections/onedrive/files/${"d".repeat(64)}/download`)) {
      return route.fulfill({
        contentType: "text/plain",
        headers: { "Content-Disposition": `attachment; filename="${selectedFile?.name ?? "cloud.txt"}"` },
        body: `${(selectedFile?.name ?? "Cloud Notes.txt").replace(/\.txt$/, "")}\n\n${text}`,
      });
    }
    return route.fulfill({ status: 404, json: { error: "not_found" } });
  });

  await page.getByLabel("Add to your library").getByRole("button", { name: /OneDrive/ }).click();
  const dialog = page.getByRole("dialog", { name: "Microsoft OneDrive" });
  await dialog.getByRole("button", { name: "Connect Microsoft OneDrive" }).click();
  await dialog.getByRole("button", { name: "Work or school" }).click();
  await expect(dialog.getByRole("button", { name: "Choose files" })).toBeEnabled({ timeout: 15_000 });
  expect(sessionBody).toMatchObject({
    accountType: "organization", accountLabel: "staff@contoso.com", accessToken: "mock-graph-token",
  });
  await dialog.getByRole("button", { name: "Choose files" }).click();
  await expect(dialog.getByText("SharePoint Cloud.txt")).toBeVisible({ timeout: 15_000 });
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.locator("div").filter({ hasText: "SharePoint Cloud.txt" }).last().getByText("Synced")).toBeVisible();
});
