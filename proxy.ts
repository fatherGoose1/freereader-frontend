import { NextRequest, NextResponse } from "next/server";

const brandAssets = new Set([
  "/icon.svg", "/favicon.ico", "/apple-touch-icon.png", "/manifest.webmanifest",
  "/icon-192.png", "/icon-maskable.png", "/logo.png", "/logo128x128.png",
]);

export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const path = request.nextUrl.pathname;
  const mobileScan = path === "/scan-mobile";
  const eduHost = host === (process.env.EDU_HOST ?? "edu.freereader.io").toLowerCase();
  const eduPath = path === "/edu" || path.startsWith("/edu/") || path.startsWith("/api/edu/");
  const asset = path.startsWith("/api/") || path.startsWith("/_next/") || brandAssets.has(path) || path.startsWith("/voice-previews/");
  let response = NextResponse.next();
  // The reader uses cross-origin OAuth/cloud-picker popups that exchange
  // postMessage with the opener. COOP same-origin severs those popup window
  // references, so keep the reader opener relationship while other routes stay
  // isolated.
  response.headers.set("Cross-Origin-Opener-Policy", path.startsWith("/reader") ? "unsafe-none" : "same-origin");
  if (eduHost && !eduPath && !asset && !mobileScan) {
    const destination = request.nextUrl.clone();
    destination.pathname = `/edu${path === "/" ? "" : path}`;
    response = NextResponse.rewrite(destination);
  }
  if (eduHost || eduPath) {
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("X-Content-Type-Options", "nosniff");
    // Host-only, non-authentication marker available before client instrumentation
    // runs, including custom EDU hosts. Spoofing this can only disable analytics.
    if (!asset || eduPath) response.cookies.set("freereader-edu-surface", "1", { path: "/", sameSite: "lax", secure: request.nextUrl.protocol === "https:" });
  } else if (!asset && request.cookies.has("freereader-edu-surface")) {
    response.cookies.delete("freereader-edu-surface");
  }
  if (mobileScan) {
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Content-Type-Options", "nosniff");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    response.headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    response.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
