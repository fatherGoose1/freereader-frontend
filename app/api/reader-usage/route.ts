import { NextResponse } from "next/server";
import { guestListening } from "../guestListening";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const installation = new URL(request.url).searchParams.get("installation_id") ?? "";
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(installation)) {
    return NextResponse.json({ error: "invalid_installation_id" }, { status: 400 });
  }
  const authorization = request.headers.get("Authorization") ?? "";
  if (authorization.length > 4103) return NextResponse.json({ error: "invalid_authorization" }, { status: 400 });
  const backend = (process.env.KOKO_BACKEND_URL ?? "https://api.freereader.io").replace(/\/$/, "");
  const secret = process.env.FREEREADER_TTS_API_TOKEN ?? process.env.PARRYT_API_TOKEN;
  const guest = !authorization && secret ? guestListening(request, installation, secret) : null;
  if (!authorization && !guest) return NextResponse.json({ error: "usage_unavailable" }, { status: 503 });
  try {
    const response = await fetch(`${backend}/api/v1/freereader/usage?installation_id=${installation}&client=web`, {
      cache: "no-store", signal: AbortSignal.timeout(10_000),
      headers: guest ? { "X-FreeReader-Guest": guest.key } : { Authorization: authorization },
    });
    const result = NextResponse.json(await response.json(), { status: response.status,
      headers: { "Cache-Control": "private, no-store" } });
    guest?.save?.(result);
    return result;
  } catch {
    return NextResponse.json({ error: "usage_unavailable" }, { status: 502 });
  }
}
