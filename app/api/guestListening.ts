import { createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { NextRequest, type NextResponse } from "next/server";

const COOKIE = "freereader-guest";

// Both usage and speech must resolve the same key, even on simultaneous first
// requests from different tabs. Pin it through network changes until midnight UTC.
export function guestListening(request: Request, installation: string, secret: string) {
  const day = new Date().toISOString().slice(0, 10);
  const digest = (purpose: string, value: string) => createHmac("sha256", secret)
    .update(`guest-listening:${purpose}:${day}:${value}`).digest("hex").slice(0, 32);
  const saved = new NextRequest(request.url, { headers: request.headers }).cookies.get(COOKIE)?.value;
  const pair = saved?.match(/^([a-f0-9]{32})\.([a-f0-9]{32})$/);
  if (pair && timingSafeEqual(Buffer.from(pair[2]), Buffer.from(digest("cookie", pair[1])))) {
    return { key: pair[1] };
  }

  // Railway supplies X-Real-IP. Never use a browser-supplied guest key or
  // forwarded chain. Without an edge address, fall back to this installation.
  const ip = request.headers.get("x-real-ip") ?? "";
  const key = digest("identity", isIP(ip)
    ? JSON.stringify([ip, request.headers.get("user-agent"), request.headers.get("accept-language")?.split(",")[0]])
    : `installation:${installation}`);
  return {
    key,
    save(response: NextResponse) {
      response.cookies.set(COOKIE, `${key}.${digest("cookie", key)}`, {
        httpOnly: true, sameSite: "lax", path: "/api", secure: new URL(request.url).protocol === "https:",
        expires: new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000),
      });
    },
  };
}
