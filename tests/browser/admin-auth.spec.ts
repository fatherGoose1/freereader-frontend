import { test, expect, type Page } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const user = {
  id: "77777777-7777-4777-8777-777777777777", email: "admin@example.com",
  aud: "authenticated", role: "authenticated", email_confirmed_at: new Date().toISOString(),
  app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: new Date().toISOString(),
};

test.beforeEach(async ({ page }) => {
  test.skip(!process.env.NEXT_PUBLIC_SUPABASE_URL, "Supabase frontend URL is needed for browser auth simulation");
  await page.route("**/auth/v1/**", (route) => {
    if (route.request().url().includes("/logout")) return route.fulfill({ status: 204 });
    if (route.request().url().endsWith("/user")) return route.fulfill({ json: user });
    return route.fulfill({ status: 400, json: { message: "Unexpected auth request" } });
  });
  await page.route("**/api/reader-licenses", (route) => route.fulfill({ json: {
    total: 2, available: 2, pool: null,
    licenses: ["AB12CD34", "EF56AB78"].map((code) => ({
      code, redeemed: false, redeemed_at: null, expires_at: "2026-12-31T23:59:59Z", expired: false,
    })),
  } }));
  await page.route("**/api/reader-licenses/register", (route) => route.fulfill({ json: { administrator_account: true } }));
});

async function openRecovery(page: Page) {
  const payload = Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  const token = `eyJhbGciOiJIUzI1NiJ9.${payload}.signature`;
  await page.goto(`/reader/admin?signup=1#access_token=${token}&refresh_token=recovery-refresh&token_type=bearer&expires_in=3600&type=recovery`);
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
}

test("password reset is available from signup and signin and returns to admin", async ({ page }) => {
  await page.goto("/reader/admin");
  await expect(page.getByRole("button", { name: "Forgot password?" })).toBeVisible();
  await page.getByRole("button", { name: "Already have an account? Sign in" }).click();
  await page.getByLabel("Email address").fill("admin@example.com");
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByLabel("Email address")).toHaveValue("admin@example.com");
  await expect(page.getByLabel("Password", { exact: true })).toHaveCount(0);
  await page.route("**/auth/v1/recover?**", (route) => {
    expect(route.request().postDataJSON().email).toBe("admin@example.com");
    const redirect = new URL(new URL(route.request().url()).searchParams.get("redirect_to")!);
    expect(redirect.pathname).toBe("/reader/admin");
    expect(redirect.searchParams.get("recovery")).toBe("1");
    expect(redirect.searchParams.get("next")).toBe("/reader/admin");
    return route.fulfill({ json: {} });
  });
  await page.getByRole("button", { name: "Send password reset link" }).click();
  await expect(page.getByRole("status")).toContainText("check your email");
  await expect(page).toHaveURL(/\/reader\/admin$/);
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await expect(page.getByRole("heading", { name: "Sign in to your admin account" })).toBeVisible();
});

test("a recovery link requires a fresh password sign-in before showing admin licenses", async ({ page }) => {
  await openRecovery(page);
  await expect(page.getByRole("table")).toHaveCount(0);
  await page.getByLabel("New password", { exact: true }).fill("new-admin-password");
  let updated = false;
  await page.route("**/auth/v1/user", (route) => {
    if (route.request().method() === "PUT") {
      expect(route.request().postDataJSON().password).toBe("new-admin-password");
      updated = true;
    }
    return route.fulfill({ json: user });
  });
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("status")).toContainText("Password updated");
  expect(updated).toBe(true);
  await expect(page.getByRole("heading", { name: "Set a new password" })).toHaveCount(0);
  await expect(page.getByRole("table")).toHaveCount(0);
  const login = page.getByRole("dialog", { name: "Sign in with your new password" });
  await expect(login.getByLabel("Email address")).toHaveValue(user.email);
  await page.route("**/auth/v1/token?grant_type=password", (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ email: user.email, password: "new-admin-password" });
    return route.fulfill({ json: { access_token: "fresh-admin-token", refresh_token: "fresh-admin-refresh", expires_in: 3600, token_type: "bearer", user } });
  });
  await login.getByLabel("Password", { exact: true }).fill("new-admin-password");
  await login.getByRole("button", { name: "Sign in with email" }).click();
  await expect(page.getByRole("table")).toContainText("AB12CD34");
  await expect(page.getByRole("table")).toContainText("EF56AB78");
  await expect(page).toHaveURL(/\/reader\/admin$/);
});

test("password setup survives a reload and lets users retry a rejected password", async ({ page }) => {
  await openRecovery(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
  await page.route("**/auth/v1/user", (route) => route.request().method() === "PUT"
    ? route.fulfill({ status: 422, json: { code: "weak_password", msg: "Choose a stronger password" } })
    : route.fulfill({ json: user }));
  await page.getByLabel("New password", { exact: true }).fill("weak-password");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Choose a stronger password");
  await expect(page.getByRole("heading", { name: "Set a new password" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save new password" })).toBeEnabled();
  await expect(page.getByRole("table")).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("recovery")).toBe("1");
  expect(new URL(page.url()).searchParams.get("next")).toBe("/reader/admin");
});

test("expired recovery links offer another reset on the admin page", async ({ page }) => {
  await page.goto("/reader/admin?signup=1#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("expired");
  await expect(page.getByRole("button", { name: "Send password reset link" })).toBeEnabled();
  await expect(page).toHaveURL(/\/reader\/admin$/);
});
