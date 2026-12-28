import { NextResponse } from "next/server";
import { testRequest } from "../../../lib/analytics-environment";

export const runtime = "nodejs";

export async function POST(request: Request) {
  // A pagehide keepalive can outlive Playwright's page.route mock. Acknowledge
  // local/test batches here so the queue drains without touching production.
  if (testRequest(request)) return NextResponse.json({ skipped: true }, { status: 202 });
  const backend = process.env.KOKO_BACKEND_URL
    ?? "https://api.freereader.io";
  const token = process.env.FREEREADER_TELEMETRY_INGEST_TOKEN;
  if (!token) {
    return NextResponse.json({ error: "telemetry_not_configured" }, { status: 503 });
  }
  const body = await request.text();
  const response = await fetch(`${backend.replace(/\/$/, "")}/api/v1/freereader/telemetry/events`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body,
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!response) {
    return NextResponse.json({ error: "telemetry_unavailable" }, { status: 502 });
  }
  const payload = await response.text();
  return new Response(payload, {
    status: response.status,
    headers: { "Content-Type": "application/json" },
  });
}
