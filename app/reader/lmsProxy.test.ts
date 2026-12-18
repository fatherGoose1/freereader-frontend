import assert from "node:assert/strict";
import test from "node:test";

const params = (path: string[]) => ({ params: Promise.resolve({ path }) });

test("reader LMS proxy rejects unauthenticated and malformed requests before contacting the backend", async (t) => {
  const { GET, POST } = await import("../api/reader-lms/[...path]/route");
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected upstream request"); });
  assert.equal((await GET(new Request("http://localhost/api/reader-lms/connections"), params(["connections"]))).status, 401);
  assert.equal((await GET(new Request("http://localhost/api/reader-lms/connections", {
    headers: { Authorization: "Bearer token" },
  }), params(["..", "connections"]))).status, 400);
  const oversized = await POST(new Request("http://localhost/api/reader-lms/connections/canvas/authorize", {
    method: "POST",
    headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
    body: "x".repeat(256 * 1024 + 1),
  }), params(["connections", "canvas", "authorize"]));
  assert.equal(oversized.status, 413);
  assert.equal(fetch.mock.callCount(), 0);
});

test("reader LMS proxy forwards authenticated requests and downloads with safe response headers", async (t) => {
  const { GET, POST, PUT, DELETE } = await import("../api/reader-lms/[...path]/route");
  const previous = process.env.KOKO_BACKEND_URL;
  process.env.KOKO_BACKEND_URL = "https://backend.example/";
  t.after(() => { if (previous === undefined) delete process.env.KOKO_BACKEND_URL; else process.env.KOKO_BACKEND_URL = previous; });
  const fetch = t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith("/connections/canvas/authorize")) {
      assert.equal(init?.method, "POST");
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer account-token");
      assert.equal(new Headers(init?.headers).get("Content-Type"), "application/json");
      assert.deepEqual(JSON.parse(String(init?.body)), { instanceUrl: "https://canvas.school.edu" });
      return Response.json({ url: "https://canvas.school.edu/login/oauth2/auth?state=abc" });
    }
    if (String(input).endsWith("/connections/google_classroom/files/f1/download")) {
      assert.equal(init?.method, "GET");
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer account-token");
      return new Response(new Uint8Array([1, 2, 3]), { headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "attachment; filename=\"Syllabus.pdf\"",
        "X-Secret": "must-not-pass",
      } });
    }
    if (String(input).endsWith("/connections/google_drive/folder")) {
      assert.equal(init?.method, "PUT");
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer account-token");
      assert.equal(new Headers(init?.headers).get("Content-Type"), "application/json");
      assert.deepEqual(JSON.parse(String(init?.body)), { folder: "https://drive.google.com/drive/folders/abc123" });
      return Response.json({ connection: { provider: "google_drive", watchFolderId: "abc123" } });
    }
    if (String(input).endsWith("/connections/canvas")) {
      assert.equal(init?.method, "DELETE");
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected LMS request: ${String(input)}`);
  });

  const auth = await POST(new Request("http://localhost/api/reader-lms/connections/canvas/authorize", {
    method: "POST",
    headers: { Authorization: "Bearer account-token", "Content-Type": "application/json" },
    body: JSON.stringify({ instanceUrl: "https://canvas.school.edu" }),
  }), params(["connections", "canvas", "authorize"]));
  assert.equal(auth.status, 200);
  assert.equal((await auth.json()).url, "https://canvas.school.edu/login/oauth2/auth?state=abc");

  const download = await GET(new Request("http://localhost/api/reader-lms/connections/google_classroom/files/f1/download", {
    headers: { Authorization: "Bearer account-token" },
  }), params(["connections", "google_classroom", "files", "f1", "download"]));
  assert.equal(download.status, 200);
  assert.equal(download.headers.get("Content-Type"), "application/pdf");
  assert.equal(download.headers.get("Content-Disposition"), "attachment; filename=\"Syllabus.pdf\"");
  assert.equal(download.headers.get("Cache-Control"), "private, no-store");
  assert.equal(download.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(download.headers.get("X-Secret"), null);
  assert.deepEqual([...new Uint8Array(await download.arrayBuffer())], [1, 2, 3]);

  const savedFolder = await PUT(new Request("http://localhost/api/reader-lms/connections/google_drive/folder", {
    method: "PUT",
    headers: { Authorization: "Bearer account-token", "Content-Type": "application/json" },
    body: JSON.stringify({ folder: "https://drive.google.com/drive/folders/abc123" }),
  }), params(["connections", "google_drive", "folder"]));
  assert.equal(savedFolder.status, 200);
  assert.equal((await savedFolder.json()).connection.watchFolderId, "abc123");

  const disconnect = await DELETE(new Request("http://localhost/api/reader-lms/connections/canvas", {
    method: "DELETE",
    headers: { Authorization: "Bearer account-token" },
  }), params(["connections", "canvas"]));
  assert.equal(disconnect.status, 204);
  assert.equal(fetch.mock.callCount(), 4);
});

test("reader LMS proxy maps backend network failures to a private 502 response", async (t) => {
  const { GET } = await import("../api/reader-lms/[...path]/route");
  t.mock.method(globalThis, "fetch", async () => { throw new TypeError("network down"); });
  const response = await GET(new Request("http://localhost/api/reader-lms/connections", {
    headers: { Authorization: "Bearer account-token" },
  }), params(["connections"]));
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "lms_unavailable" });
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
});
