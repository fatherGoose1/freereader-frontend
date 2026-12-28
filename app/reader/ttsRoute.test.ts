import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../api/tts/route";
import { GET as usage } from "../api/reader-usage/route";

test("landing speech requests let the backend select a voice after detecting language", async (t) => {
  const originalToken = process.env.FREEREADER_TTS_API_TOKEN;
  const originalBackend = process.env.KOKO_BACKEND_URL;
  process.env.FREEREADER_TTS_API_TOKEN = "test-token";
  process.env.KOKO_BACKEND_URL = "https://speech.example";
  t.after(() => {
    if (originalToken === undefined) delete process.env.FREEREADER_TTS_API_TOKEN;
    else process.env.FREEREADER_TTS_API_TOKEN = originalToken;
    if (originalBackend === undefined) delete process.env.KOKO_BACKEND_URL;
    else process.env.KOKO_BACKEND_URL = originalBackend;
  });

  const fetch = t.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).get("X-FreeReader-Test"), "1");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      text: "Bonjour l'ami",
      speed: 1,
      detect_language: true,
      steps: 12,
    });
    return new Response(new Uint8Array([1]), {
      headers: {
        "Content-Type": "audio/mp4",
        "X-TTS-Model": "supertonic-3-fp32",
        "X-TTS-Language": "fr",
      },
    });
  });
  const request = new Request("http://localhost/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-FreeReader-User-Token": "reader-token" },
    body: JSON.stringify({
      text: "Bonjour l'ami",
      speed: 1,
      detectLanguage: true,
      voice: "M3",
      steps: 12,
    }),
  });

  const response = await POST(request);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("X-TTS-Language"), "fr");
  assert.equal(fetch.mock.callCount(), 1);
});

test("English narration forwards the selected Kokoro voice", async (t) => {
  const originalToken = process.env.FREEREADER_TTS_API_TOKEN;
  const originalBackend = process.env.KOKO_BACKEND_URL;
  process.env.FREEREADER_TTS_API_TOKEN = "test-token";
  process.env.KOKO_BACKEND_URL = "https://speech.example";
  t.after(() => {
    if (originalToken === undefined) delete process.env.FREEREADER_TTS_API_TOKEN;
    else process.env.FREEREADER_TTS_API_TOKEN = originalToken;
    if (originalBackend === undefined) delete process.env.KOKO_BACKEND_URL;
    else process.env.KOKO_BACKEND_URL = originalBackend;
  });
  const fetch = t.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).has("X-FreeReader-Test"), false);
    assert.deepEqual(JSON.parse(String(init?.body)), {
      text: "A creator voice preview.",
      speed: 1.1,
      voice: "af_bella",
      steps: 12,
    });
    return new Response(new Uint8Array([1]), { headers: { "Content-Type": "audio/mp4" } });
  });
  const response = await POST(new Request("https://www.freereader.io/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-FreeReader-User-Token": "reader-token" },
    body: JSON.stringify({
      text: "A creator voice preview.",
      speed: 1.1,
      language: "en",
      voice: "af_bella",
      steps: 12,
    }),
  }));

  assert.equal(response.status, 200);
  assert.equal(fetch.mock.callCount(), 1);
});

test("English Supertonic requests tell the backend which model to use", async (t) => {
  const originalToken = process.env.FREEREADER_TTS_API_TOKEN;
  process.env.FREEREADER_TTS_API_TOKEN = "test-token";
  t.after(() => {
    if (originalToken === undefined) delete process.env.FREEREADER_TTS_API_TOKEN;
    else process.env.FREEREADER_TTS_API_TOKEN = originalToken;
  });
  const fetch = t.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.deepEqual(JSON.parse(String(init?.body)), {
      texts: ["A creator voice preview."], speed: 1.1, voice: "F1", language: "en", engine: "supertonic", steps: 12,
    });
    return new Response(new Uint8Array([1]), { headers: { "Content-Type": "audio/mp4" } });
  });
  const response = await POST(new Request("http://localhost/api/tts", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-FreeReader-User-Token": "reader-token" },
    body: JSON.stringify({ texts: ["A creator voice preview."], speed: 1.1, language: "en", engine: "supertonic", voice: "F1", steps: 12 }),
  }));
  assert.equal(response.status, 200);
  assert.equal(fetch.mock.callCount(), 1);
});

test("lite is an explicit English Heart opt-in and does not request Kokoro word timings", async (t) => {
  const originalToken = process.env.FREEREADER_TTS_API_TOKEN;
  process.env.FREEREADER_TTS_API_TOKEN = "test-token";
  t.after(() => {
    if (originalToken === undefined) delete process.env.FREEREADER_TTS_API_TOKEN;
    else process.env.FREEREADER_TTS_API_TOKEN = originalToken;
  });
  const fetch = t.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
    const voice = (JSON.parse(String(init?.body)) as { voice: string }).voice;
    assert.deepEqual(JSON.parse(String(init?.body)), {
      texts: ["Hello reader."], speed: 1, voice, language: "en", engine: "paradee_lite", steps: 12,
    });
    assert.ok(voice === "af_heart" || voice === "lite_wren");
    return new Response(new Uint8Array([1]), { headers: { "Content-Type": "audio/mp4", "X-TTS-Model": "paradee-v2f-lite-en" } });
  });
  const headers = { "Content-Type": "application/json", "X-FreeReader-User-Token": "reader-token" };
  const body = { texts: ["Hello reader."], speed: 1, voice: "af_heart", language: "en", engine: "paradee_lite", steps: 12 };
  assert.equal((await POST(new Request("http://localhost/api/tts", { method: "POST", headers, body: JSON.stringify(body) }))).status, 200);
  assert.equal((await POST(new Request("http://localhost/api/tts", { method: "POST", headers,
    body: JSON.stringify({ ...body, voice: "lite_wren" }) }))).status, 200);
  assert.equal((await POST(new Request("http://localhost/api/tts", { method: "POST", headers,
    body: JSON.stringify({ ...body, voice: "af_bella" }) }))).status, 400);
  assert.equal(fetch.mock.callCount(), 2);
});

test("all signed-in requests use the same audio quality and guests need audiobook context", async (t) => {
  const originalToken = process.env.FREEREADER_TTS_API_TOKEN;
  process.env.FREEREADER_TTS_API_TOKEN = "test-token";
  t.after(() => {
    if (originalToken === undefined) delete process.env.FREEREADER_TTS_API_TOKEN;
    else process.env.FREEREADER_TTS_API_TOKEN = originalToken;
  });
  const bodies: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    assert.equal(new Headers(init?.headers).get("X-FreeReader-User-Token"), bodies.length === 1 ? "subscriber-token" : "reader-token");
    return new Response(new Uint8Array([1]), { headers: { "Content-Type": "audio/mp4" } });
  });

  const enhanced = await POST(new Request("http://localhost/api/tts", {
    method: "POST", headers: { "Content-Type": "application/json", "X-FreeReader-User-Token": "subscriber-token" },
    body: JSON.stringify({ text: "Hello reader.", speed: 1, voice: "af_heart", quality: "enhanced" }),
  }));
  const standard = await POST(new Request("http://localhost/api/tts", {
    method: "POST", headers: { "Content-Type": "application/json", "X-FreeReader-User-Token": "reader-token" },
    body: JSON.stringify({ text: "Hello reader.", speed: 1, voice: "af_heart", quality: "standard" }),
  }));

  assert.equal(enhanced.status, 200);
  assert.equal(standard.status, 200);
  assert.ok(!("quality" in (bodies[0] as Record<string, unknown>)));
  assert.ok(!("quality" in (bodies[1] as Record<string, unknown>)));
  const anonymous = await POST(new Request("http://localhost/api/tts", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: "Hello reader.", speed: 1, quality: "enhanced" }),
  }));
  assert.equal(anonymous.status, 401);
  const video = await POST(new Request("http://localhost/api/tts", {
    method: "POST", headers: { "X-FreeReader-Context": JSON.stringify({ source: "youtube_narration", installation_id: crypto.randomUUID() }) },
    body: JSON.stringify({ text: "Hello reader.", speed: 1 }),
  }));
  assert.equal(video.status, 401);
  assert.equal(bodies.length, 2);
});

test("guest usage and playback use the same daily server identity across tabs and private windows", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-28T23:59:59Z") });
  const originalToken = process.env.FREEREADER_TTS_API_TOKEN;
  process.env.FREEREADER_TTS_API_TOKEN = "test-token";
  t.after(() => {
    if (originalToken === undefined) delete process.env.FREEREADER_TTS_API_TOKEN;
    else process.env.FREEREADER_TTS_API_TOKEN = originalToken;
  });
  const keys: (string | null)[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const upstream = new Headers(init?.headers);
    keys.push(upstream.get("X-FreeReader-Guest"));
    assert.equal(upstream.has("X-Real-IP"), false);
    assert.equal(upstream.has("X-FreeReader-User-Token"), false);
    if (String(input).includes("/usage?")) return Response.json({ plan: "free", daily_budget_seconds: 900 });
    assert.equal(upstream.get("Authorization"), "Bearer test-token");
    assert.equal(upstream.get("X-FreeReader-Client"), "web");
    return Response.json({ error: "daily_audio_limit_reached" }, { status: 403 });
  });
  const headers = { "X-Real-IP": "192.0.2.1", "User-Agent": "Browser", "Accept-Language": "en-US,en;q=0.9",
    "X-FreeReader-Guest": "a".repeat(32) };
  const getUsage = (overrides = {}) => usage(new Request(`https://www.example/api/reader-usage?installation_id=${crypto.randomUUID()}`,
    { headers: { ...headers, ...overrides } }));
  const first = await getUsage();
  assert.equal(first.status, 200);
  const cookie = first.headers.get("set-cookie")!;
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /Secure/i);
  assert.doesNotMatch(cookie, /192\.0\.2\.1|Browser/);
  assert.match(keys[0]!, /^[0-9a-f]{32}$/);
  assert.notEqual(keys[0], headers["X-FreeReader-Guest"]);
  const speech = await POST(new Request("https://www.example/api/tts", {
    method: "POST", headers: { ...headers, "Accept-Language": "en-US",
      "X-FreeReader-Context": JSON.stringify({ installation_id: crypto.randomUUID(), source: "audiobook" }) },
    body: JSON.stringify({ texts: ["Hello"], speed: 1, engine: "paradee_lite", language: "en", voice: "af_heart" }),
  }));
  assert.equal(speech.status, 403);
  assert.equal((await speech.json()).error, "daily_audio_limit_reached");
  assert.equal(keys[1], keys[0]);
  const changedNetwork = { "X-Real-IP": "192.0.2.2" };
  await getUsage({ ...changedNetwork, Cookie: cookie.split(";")[0] });
  assert.equal(keys[2], keys[0]);
  await getUsage({ ...changedNetwork, Cookie: cookie.split(";")[0].replace(String(keys[0]), "f".repeat(32)) });
  await getUsage(changedNetwork);
  assert.notEqual(keys[3], keys[0]);
  assert.equal(keys[3], keys[4]);
  t.mock.timers.tick(1000);
  await getUsage({ Cookie: cookie.split(";")[0] });
  await getUsage();
  assert.notEqual(keys[5], keys[0]);
  assert.equal(keys[5], keys[6]);
});

test("reader word timings request preserves the audio-and-timings archive", async (t) => {
  const originalToken = process.env.FREEREADER_TTS_API_TOKEN;
  process.env.FREEREADER_TTS_API_TOKEN = "test-token";
  t.after(() => {
    if (originalToken === undefined) delete process.env.FREEREADER_TTS_API_TOKEN;
    else process.env.FREEREADER_TTS_API_TOKEN = originalToken;
  });
  t.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.deepEqual(JSON.parse(String(init?.body)), {
      texts: ["Hello reader."], speed: 1, voice: "af_heart", word_timings: true,
    });
    return new Response(new Uint8Array([1, 2, 3]), {
      headers: { "Content-Type": "application/zip", "X-Audio-Durations": "2.000000" },
    });
  });
  const response = await POST(new Request("http://localhost/api/tts", {
    method: "POST", headers: { "Content-Type": "application/json", "X-FreeReader-User-Token": "reader-token" },
    body: JSON.stringify({ texts: ["Hello reader."], speed: 1, voice: "af_heart", word_timings: true }),
  }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("X-Audio-Durations"), "2.000000");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array([1, 2, 3]));
});
