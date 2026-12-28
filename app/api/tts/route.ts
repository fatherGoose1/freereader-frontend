import { NextResponse } from "next/server";
import { testHeaders } from "../../../lib/analytics-environment";
import { guestListening } from "../guestListening";
import { normalizeCapitalization } from "../../reader/speechText";
import { isLightVoice } from "../../reader/voices";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as {
    text?: unknown; texts?: unknown; speed?: unknown;
    language?: unknown; detectLanguage?: unknown; voice?: unknown; voiceName?: unknown; steps?: unknown; engine?: unknown; word_timings?: unknown; quality?: unknown;
  } | null;
  if (!body || typeof body.speed !== "number" || !Number.isFinite(body.speed)) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const texts = Array.isArray(body.texts)
    ? body.texts.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    : null;
  const single = typeof body.text === "string" && body.text.trim() ? body.text : null;
  if (!single && !texts?.length) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  if (body.engine !== undefined && body.engine !== "supertonic" && body.engine !== "kokoro" && body.engine !== "paradee_lite") {
    return NextResponse.json({ error: "invalid_engine" }, { status: 400 });
  }
  if (body.engine === "paradee_lite" && (body.language !== "en" || typeof body.voice !== "string" || !isLightVoice(body.voice) || body.detectLanguage === true)) {
    return NextResponse.json({ error: "invalid_lite_request" }, { status: 400 });
  }
  const upstreamBody: Record<string, unknown> = texts
    ? { texts: texts.map(normalizeCapitalization), speed: body.speed }
    : { text: normalizeCapitalization(single!), speed: body.speed };
  // When detecting a language, let the backend choose a voice for the detected engine.
  // A Supertonic voice would be invalid if the text is detected as English (Kokoro).
  if (body.detectLanguage === true) {
    upstreamBody.detect_language = true;
    if (body.engine && typeof body.voice === "string") upstreamBody.voice = body.voice;
    if (typeof body.steps === "number") upstreamBody.steps = body.steps;
  } else {
    if (typeof body.language === "string" && (body.language !== "en" || body.engine === "supertonic" || body.engine === "paradee_lite")) upstreamBody.language = body.language;
    if (typeof body.voice === "string") upstreamBody.voice = body.voice;
    if (typeof body.steps === "number") upstreamBody.steps = body.steps;
  }
  if (body.engine) upstreamBody.engine = body.engine;
  if (body.word_timings === true) upstreamBody.word_timings = true;
  if (typeof body.voiceName === "string" && body.voiceName.trim()) upstreamBody.voice_name = body.voiceName.trim().slice(0, 80);
  const backend = process.env.KOKO_BACKEND_URL
    ?? "https://api.freereader.io";
  const token = process.env.FREEREADER_TTS_API_TOKEN ?? process.env.PARRYT_API_TOKEN;
  if (!token) return NextResponse.json({ error: "speech_not_configured" }, { status: 503 });
  const upstreamContext = (request.headers.get("x-freereader-context") ?? "").slice(0, 2048);
  const upstreamUser = (request.headers.get("x-freereader-user-token") ?? "").slice(0, 4096);
  let guest;
  if (!upstreamUser) {
    let context;
    try { context = JSON.parse(upstreamContext); } catch { /* Reject missing or malformed context below. */ }
    if (context?.source !== "audiobook" || typeof context.installation_id !== "string") {
      return NextResponse.json({ error: "sign_in_required" }, { status: 401 });
    }
    guest = guestListening(request, context.installation_id, token);
  }

  let response: Response;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  request.signal.addEventListener("abort", onAbort);
  const timeout = setTimeout(() => controller.abort(), 120_000);
  try {
    response = await fetch(`${backend.replace(/\/$/, "")}/api/v1/freereader/speech`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(upstreamContext ? { "X-FreeReader-Context": upstreamContext } : {}),
        ...(upstreamUser ? { "X-FreeReader-User-Token": upstreamUser } : {}),
        ...(guest ? { "X-FreeReader-Guest": guest.key } : {}),
        "X-FreeReader-Client": "web",
        ...testHeaders(request),
      },
      body: JSON.stringify(upstreamBody),
      signal: controller.signal,
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "speech_unavailable" }, { status: 502 });
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", onAbort);
  }
  if (!response.ok) {
    const payload = await response.text();
    const result = new NextResponse(payload, {
      status: response.status,
      headers: { "Content-Type": response.headers.get("Content-Type") ?? "application/json", "Cache-Control": "private, no-store" },
    });
    guest?.save?.(result);
    return result;
  }
  const contentType = response.headers.get("Content-Type") ?? "";
  const valid = contentType.startsWith("audio/") || contentType.startsWith("application/zip");
  if (!valid || !response.body) {
    return NextResponse.json({ error: "invalid_speech_response" }, { status: 502 });
  }
  const headers = new Headers({ "Content-Type": contentType, "Cache-Control": "private, no-store" });
  for (const name of ["X-Audio-Duration", "X-Audio-Durations", "X-Generation-Seconds", "X-TTS-Model", "X-TTS-Language"]) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  const result = new NextResponse(response.body, { status: 200, headers });
  guest?.save?.(result);
  return result;
}
