// Playwright runs `next start`, so NODE_ENV alone cannot separate local tests
// from the public reader. Keep the decision independent of identity and quota.
function productionHost(host: string) {
  return /^(www\.)?freereader\.io(:\d+)?$/i.test(host);
}

const automation = /HeadlessChrome|FreeReaderDeploymentCheck\//i;

export function testBrowser() {
  return typeof window !== "undefined" && (
    process.env.NODE_ENV !== "production" || !productionHost(window.location.hostname) ||
    window.navigator.webdriver || automation.test(window.navigator.userAgent)
  );
}

export function testRequest(request: Request) {
  const host = request.headers.get("host") ?? new URL(request.url).hostname;
  return process.env.NODE_ENV === "development" || process.env.FREEREADER_TEST === "1" || !productionHost(host) ||
    request.headers.get("X-FreeReader-Test") === "1" ||
    automation.test(request.headers.get("user-agent") ?? "");
}

export function testHeaders(request?: Request): Record<string, string> {
  return (request ? testRequest(request) : testBrowser()) ? { "X-FreeReader-Test": "1" } : {};
}
