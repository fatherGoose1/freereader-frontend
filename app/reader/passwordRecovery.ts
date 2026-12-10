const COMPLETED_KEY = "freereader-password-reset-completed";
const MAX_AGE_MS = 5 * 60 * 1000;

export function isPasswordRecoveryUrl(url: URL): boolean {
  const hash = new URLSearchParams(url.hash.slice(1));
  return ["1", "signin"].includes(url.searchParams.get("recovery") ?? "")
    || url.searchParams.get("type") === "recovery" || hash.get("type") === "recovery";
}

export function detectSignInCallback(url: URL, params: Record<string, string>): boolean {
  return !isPasswordRecoveryUrl(url)
    && Boolean(params.access_token || params.error || params.error_description || params.error_code);
}

export function recoveryReturnPath(url: URL): string {
  const next = url.searchParams.get("next");
  if (next?.startsWith("/") && !next.startsWith("//") && !/[\\\r\n]/.test(next)) {
    const destination = new URL(next, url.origin);
    if (destination.origin === url.origin) return destination.pathname + destination.search + destination.hash;
  }
  const destination = new URL(url);
  for (const key of ["recovery", "next", "code", "token_hash", "type", "error", "error_code", "error_description"]) destination.searchParams.delete(key);
  if (destination.pathname === "/reader/admin") destination.searchParams.delete("signup");
  if (destination.pathname === "/") destination.pathname = "/reader/audiobooks";
  // Auth fragments contain credentials, not a document anchor.
  const hash = /(?:^|&)(?:access_token|refresh_token|error)=/.test(destination.hash.slice(1)) ? "" : destination.hash;
  return destination.pathname + destination.search + hash;
}

export function passwordResetRedirect(url: URL): string {
  const next = recoveryReturnPath(url);
  const callback = new URL(next.startsWith("/reader/admin") ? "/reader/admin" : "/reader/audiobooks", url.origin);
  callback.searchParams.set("recovery", "1");
  callback.searchParams.set("next", next);
  return callback.href;
}

export function rememberRecoveryCompletion(path: string) {
  try { sessionStorage.setItem(COMPLETED_KEY, JSON.stringify({ path, at: Date.now() })); } catch { /* Optional promotion suppression after navigation. */ }
}

export function takeRecoveryCompletion(url: URL): boolean {
  try {
    const stored = sessionStorage.getItem(COMPLETED_KEY);
    if (!stored) return false;
    sessionStorage.removeItem(COMPLETED_KEY);
    const { path, at } = JSON.parse(stored);
    return path === url.pathname + url.search + url.hash && Number.isFinite(at) && Date.now() >= at && Date.now() - at < MAX_AGE_MS;
  } catch { return false; }
}
