import type { EnhancedPlanId } from "./enhanced";
import { testHeaders } from "../../lib/analytics-environment";
import { checkoutAttribution, rememberPaywall, trackPaywall, type Paywall } from "./paywall";

// Pro and Premium were retired. Only the Gold intervals can be purchased.
export type PaidPlan = EnhancedPlanId;

export interface PlanPrice {
  amount_cents: number;
  currency: "usd";
  interval: "month" | "year";
}

export async function fetchPlanPrice(plan: PaidPlan): Promise<PlanPrice> {
  // The pricing page renders on the server (including at build time); the
  // browser uses the same-origin proxy so local ports do not depend on CORS.
  const endpoint = typeof window === "undefined"
    ? `${(process.env.KOKO_BACKEND_URL ?? "https://api.freereader.io").replace(/\/$/, "")}/api/v1/freereader/billing/price?plan=${plan}`
    : `/api/billing/price?plan=${plan}`;
  const response = await fetch(endpoint);
  if (!response.ok) throw new Error("price_unavailable");
  const price = await response.json() as Partial<PlanPrice>;
  if (typeof price.amount_cents !== "number" || !Number.isInteger(price.amount_cents) || price.amount_cents < 0 || price.currency !== "usd" || !["month", "year"].includes(price.interval ?? "")) {
    throw new Error("invalid_plan_price");
  }
  return price as PlanPrice;
}

type CheckoutPath = "checkout" | "gold-offer-checkout" | "signup-offer-checkout" | "christmas-offer-checkout";

async function billingUrl(path: CheckoutPath | "portal", token: string, plan?: PaidPlan, wall?: Paywall): Promise<string> {
  const paywall = wall && checkoutAttribution(wall);
  const body = path === "checkout" ? { plan, paywall } : paywall ? { paywall } : undefined;
  const response = await fetch(`/api/billing/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, ...testHeaders(), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    if (path.endsWith("-offer-checkout")) throw new Error(response.status === 410 ? "gold_offer_expired" : response.status === 403 || response.status === 409 ? "gold_offer_ineligible" : "gold_offer_unavailable");
    if (path === "checkout" && response.status === 409) {
      const detail = await response.json().catch(() => null) as { error?: string } | null;
      if (detail?.error === "manage_existing_subscription") return billingUrl("portal", token);
      if (detail?.error === "manage_apple_subscription") throw new Error("manage_apple_subscription");
    }
    throw new Error("checkout_unavailable");
  }
  const data = await response.json() as { url?: unknown };
  if (typeof data.url !== "string") throw new Error("checkout_unavailable");
  const url = new URL(data.url);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".stripe.com")) throw new Error("checkout_unavailable");
  return url.href;
}

async function checkout(path: CheckoutPath, token: string, plan: PaidPlan, wall?: Paywall) {
  try {
    const url = await billingUrl(path, token, plan, wall);
    if (wall) {
      if (new URL(url).hostname === "billing.stripe.com") trackPaywall(wall, "manage_subscription", plan);
      else {
        rememberPaywall(wall, plan, "stripe");
        trackPaywall(wall, "checkout_viewed", plan);
      }
    }
    return url;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    if (wall) trackPaywall(wall, reason === "manage_apple_subscription" ? "manage_subscription"
      : reason === "gold_offer_ineligible" || reason === "gold_offer_expired" ? "offer_ineligible" : "checkout_failed", plan);
    throw error;
  }
}

export function startCheckout(token: string, plan: PaidPlan = "gold_monthly", wall?: Paywall): Promise<string> {
  return checkout("checkout", token, plan, wall);
}

export function startGoldOfferCheckout(token: string, wall?: Paywall): Promise<string> {
  return checkout("gold-offer-checkout", token, "gold_yearly", wall);
}

export function startSignupOfferCheckout(token: string, wall?: Paywall): Promise<string> {
  return checkout("signup-offer-checkout", token, "gold_yearly", wall);
}

export function startChristmasOfferCheckout(token: string, wall?: Paywall): Promise<string> {
  return checkout("christmas-offer-checkout", token, "gold_yearly", wall);
}

export function manageSubscription(token: string): Promise<string> {
  return billingUrl("portal", token);
}
