import { test, expect, type Locator } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const user = {
  id: "77777777-7777-4777-8777-777777777777", email: "reader@example.com", aud: "authenticated", role: "authenticated",
  email_confirmed_at: new Date().toISOString(), app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {}, created_at: new Date().toISOString(),
};
const payload = Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
const recoveryHash = `#access_token=eyJhbGciOiJIUzI1NiJ9.${payload}.signature&refresh_token=recovery-refresh&token_type=bearer&expires_in=3600&type=recovery`;

async function expectBlueAction(button: Locator) {
  await expect(button).toBeVisible();
  await expect(button).toBeInViewport();
  await expect(button).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(button).toHaveCSS("background-color", /^rgb\((54, 91, 214|41, 75, 190)\)$/);
}

test.beforeEach(async ({ page }) => {
  test.skip(!process.env.NEXT_PUBLIC_SUPABASE_URL, "Supabase frontend URL is needed for browser auth simulation");
  await page.route("**/auth/v1/**", (route) => {
    if (route.request().url().endsWith("/user")) return route.fulfill({ json: user });
    if (route.request().url().includes("/logout")) return route.fulfill({ status: 204 });
    return route.fulfill({ status: 400, json: { message: "Unexpected auth request" } });
  });
  await page.route("**/api/telemetry", (route) => route.fulfill({ status: 202, json: {} }));
  await page.route("**/api/reader-usage**", (route) => route.fulfill({ json: { plan: "free", billing_source: "stripe" } }));
});

test("reader reset is isolated, closes after one save, and returns to the original deep link after fresh sign-in", async ({ page }) => {
  let appRequests = 0, passwordUpdates = 0, logouts = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/reader-usage") || request.url().includes("/api/v1/freereader/")) appRequests++;
    if (request.url().includes("/logout")) logouts++;
  });
  await page.route("**/auth/v1/user", (route) => {
    if (route.request().method() === "PUT") {
      expect(route.request().postDataJSON()).toMatchObject({ password: "new-reader-password" });
      passwordUpdates++;
    }
    return route.fulfill({ json: user });
  });
  const next = "/reader/audiobooks?library=recent#saved-book";
  await page.goto(`/reader/audiobooks?recovery=1&next=${encodeURIComponent(next)}${recoveryHash}`);
  const reset = page.getByRole("dialog", { name: "Set a new password", exact: true });
  await expect(reset).toBeVisible();
  await expectBlueAction(reset.getByRole("button", { name: "Save new password" }));
  await page.waitForTimeout(500); // Allow any automatic first-login offer/usage effects to run.
  expect(appRequests).toBe(0);
  await expect(page.getByRole("button", { name: "Account settings" })).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Upgrade to FreeReader Gold" })).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.endsWith("-auth-token")))).toEqual([]);
  await reset.getByLabel("New password").fill("new-reader-password");
  await reset.getByRole("button", { name: "Save new password" }).click();
  await expect(reset).toHaveCount(0);
  const login = page.getByRole("dialog", { name: "Sign in with your new password" });
  await expect(login).toBeVisible();
  await expectBlueAction(login.getByRole("button", { name: "Sign in with email" }));
  expect(passwordUpdates).toBe(1);
  expect(logouts).toBe(1);
  expect(appRequests).toBe(0);
  expect(await page.evaluate(() => sessionStorage.getItem("freereader-password-recovery"))).toBeNull();
  await page.reload();
  await expect(login).toBeVisible();
  await expect(reset).toHaveCount(0);
  await page.route("**/auth/v1/token?grant_type=password", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ email: user.email, password: "new-reader-password" });
    return route.fulfill({ json: { access_token: "fresh-reader-token", refresh_token: "fresh-reader-refresh", expires_in: 3600, token_type: "bearer", user } });
  });
  await login.getByLabel("Email address").fill(user.email);
  await login.getByLabel("Password", { exact: true }).fill("new-reader-password");
  await login.getByRole("button", { name: "Sign in with email" }).click();
  await expect(page).toHaveURL(new RegExp(`${next.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
  await expect(page.getByRole("button", { name: "Account settings" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog", { name: "Upgrade to FreeReader Gold" })).toHaveCount(0);
  expect(passwordUpdates).toBe(1);
});

test("reset email preserves the reader page and does not carry Gold-offer intent into the callback", async ({ page }) => {
  await page.goto("/reader/audiobooks?library=recent#saved-book");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const login = page.getByRole("dialog", { name: "Sign in to generate audio" });
  await login.getByRole("button", { name: "Forgot password?" }).click();
  await expectBlueAction(login.getByRole("button", { name: "Send reset link" }));
  await login.getByLabel("Email address").fill(user.email);
  await page.route("**/auth/v1/recover?**", (route) => {
    const callback = new URL(new URL(route.request().url()).searchParams.get("redirect_to")!);
    expect(callback.pathname).toBe("/reader/audiobooks");
    expect(callback.searchParams.get("recovery")).toBe("1");
    expect(callback.searchParams.get("next")).toBe("/reader/audiobooks?library=recent#saved-book");
    expect(callback.searchParams.has("offer")).toBe(false);
    return route.fulfill({ json: {} });
  });
  await login.getByRole("button", { name: "Send reset link" }).click();
  await expect(login.getByRole("status")).toContainText("check your email");
});

test("a legacy reset link cannot trigger a stale Gold checkout or offer", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("freereaderUpgradePlan", "gold_yearly");
    sessionStorage.setItem("freereaderGold50Checkout", "gold25");
  });
  let checkoutRequests = 0;
  await page.route("**/api/billing/**", (route) => { checkoutRequests++; return route.fulfill({ status: 500, json: {} }); });
  await page.goto(`/reader/audiobooks?offer=gold25${recoveryHash}`);
  await expect(page.getByRole("dialog", { name: "Set a new password", exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  expect(checkoutRequests).toBe(0);
});

test("a reset callback falling back to the homepage retains its admin destination", async ({ page }) => {
  await page.goto(`/?recovery=1&next=%2Freader%2Fadmin${recoveryHash}`);
  await expect(page.getByRole("dialog", { name: "Set a new password", exact: true })).toBeVisible();
  await expectBlueAction(page.getByRole("dialog").getByRole("button", { name: "Save new password" }));
  expect(new URL(page.url()).searchParams.get("next")).toBe("/reader/admin");
  await expect(page.getByRole("button", { name: "Account settings" })).toHaveCount(0);
});

test("an expired reset link can be requested again without leaving the original recovery page", async ({ page }) => {
  await page.goto("/reader/admin?recovery=1&next=%2Freader%2Fadmin#error=access_denied&error_code=otp_expired&error_description=Expired");
  const dialog = page.getByRole("dialog", { name: "Request a new reset link" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert")).toContainText("expired");
  await expectBlueAction(dialog.getByRole("button", { name: "Send reset link" }));
  expect(new URL(page.url()).pathname).toBe("/reader/admin");
});
