import { NextResponse } from "next/server";
import { testRequest } from "../../../../lib/analytics-environment";

export const runtime = "nodejs";

const ACTIONS = new Set(["checkout", "portal", "gold-offer-checkout", "signup-offer-checkout", "christmas-offer-checkout"]);
const PLANS = new Set(["gold_yearly", "gold_monthly"]);

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!ACTIONS.has(action)) return NextResponse.json({ error: "invalid_action" }, { status: 404 });
  const supplied = request.headers.get("Authorization") ?? "";
  if (!supplied.startsWith("Bearer ") || supplied.length > 4103) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = action !== "portal" ? await request.json().catch(() => null) as {
    plan?: unknown; paywall?: Record<string, unknown>;
  } | null : null;
  if (action === "checkout" && (!body || typeof body.plan !== "string" || !PLANS.has(body.plan))) {
    return NextResponse.json({ error: "invalid_plan" }, { status: 400 });
  }
  const backend = (process.env.KOKO_BACKEND_URL ?? "https://api.freereader.io").replace(/\/$/, "");
  const { installation_id, session_id, paywall_id, trigger } = body?.paywall ?? {};
  const paywall = !testRequest(request) && [installation_id, session_id, paywall_id, trigger].every((v) => typeof v === "string" && v.length <= 64)
    ? { installation_id, session_id, paywall_id, trigger } : undefined;
  const payload = action === "checkout" ? { plan: body?.plan, paywall } : paywall ? { paywall } : undefined;
  try {
    const response = await fetch(`${backend}/api/v1/freereader/billing/${action}`, {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(30_000),
      headers: { Authorization: supplied, ...(payload ? { "Content-Type": "application/json" } : {}) },
      body: JSON.stringify(payload),
    });
    return NextResponse.json(await response.json(), { status: response.status, headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "billing_unavailable" }, { status: 502 });
  }
}
