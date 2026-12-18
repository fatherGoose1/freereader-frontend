import { NextResponse } from "next/server";

export function readerProxy(service: "lms" | "feeds") {
  return (request: Request, context: { params: Promise<{ path: string[] }> }) => proxy(service, request, context);
}

async function proxy(service: "lms" | "feeds", request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const opml = service === "feeds" && path.join("/") === "import";
  const maxBody = opml ? 2_000_000 : 256 * 1024;
  if (!path.length || path.length > 6 || path.some((part) => !/^[a-zA-Z0-9_-]{1,200}$/.test(part))) {
    return NextResponse.json({ error: "invalid_path" }, { status: 400 });
  }
  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ") || authorization.length > 8192) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  let body: Uint8Array<ArrayBuffer> | undefined;
  if ((request.method === "POST" || request.method === "PUT") && request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > maxBody) {
          await reader.cancel();
          return NextResponse.json({ error: "request_too_large" }, { status: 413 });
        }
        chunks.push(chunk.value);
      }
      body = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
    } finally {
      reader.releaseLock();
    }
  }
  const backend = (process.env.KOKO_BACKEND_URL ?? "https://api.freereader.io").replace(/\/$/, "");
  const controller = new AbortController();
  const abort = () => controller.abort();
  request.signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, service === "feeds" ? 55_000 : 240_000);
  try {
    const upstream = await fetch(`${backend}/api/v1/freereader/${service}/${path.map(encodeURIComponent).join("/")}`, {
      method: request.method,
      headers: {
        Authorization: authorization,
        ...(body ? { "Content-Type": opml ? "text/x-opml" : "application/json" } : {}),
      },
      body: body && !opml ? new TextDecoder().decode(body) : body,
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    const headers = new Headers({
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Vary": "Authorization",
    });
    for (const name of ["Content-Type", "Content-Disposition", "Retry-After"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return NextResponse.json(
      { error: `${service}_unavailable` },
      { status: 502, headers: { "Cache-Control": "private, no-store" } },
    );
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", abort);
  }
}
