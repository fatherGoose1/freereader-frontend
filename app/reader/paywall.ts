import { isEnhancedPlan, type EnhancedPlanId } from "./enhanced";
import { AUTH_PAYWALL_KEY } from "./goldOffer";
import { recordTelemetry, telemetryContext } from "./telemetry";

const placements = {
  first_login: "onboarding",
  reader_upgrade_button: "reader_upgrade",
  library_upgrade_button: "reader_upgrade",
  account_upgrade_button: "reader_upgrade",
  floating_upgrade_button: "reader_upgrade",
  upgrade_banner: "reader_upgrade",
  premium_voice_selected: "reader_upgrade",
  voice_cloning_selected: "reader_upgrade",
  daily_listening_limit_reached: "reader_upgrade",
  checkout_retry: "reader_upgrade",
  gold25: "web_offer",
  gold50: "web_offer",
  christmas: "web_offer",
} as const;

export type PaywallTrigger = keyof typeof placements;
export type Paywall = { paywall_id: string; trigger: PaywallTrigger };
type Action = "start_trial" | "purchase" | "dismiss" | "sign_in_required" | "sign_in_failed"
  | "pricing_failed" | "checkout_failed" | "checkout_cancelled" | "offer_ineligible" | "manage_subscription";

export function newPaywall(trigger: PaywallTrigger): Paywall {
  return { trigger, paywall_id: crypto.randomUUID() };
}

export function trackPaywall(wall: Paywall, event: "paywall_viewed" | "paywall_plan_selected" | "checkout_viewed" | Action, plan?: EnhancedPlanId) {
  const action = event !== "paywall_viewed" && event !== "paywall_plan_selected" && event !== "checkout_viewed";
  try {
    recordTelemetry(action ? "paywall_action_selected" : event, {
      ...wall, placement: placements[wall.trigger], ...(plan && { plan }), ...(action && { action: event }),
    });
  } catch { /* Storage restrictions must never block checkout. */ }
}

export function checkoutAttribution(wall: Paywall) {
  try {
    const { installation_id, session_id } = telemetryContext();
    return { ...wall, installation_id, session_id };
  } catch { return undefined; }
}

// Each redirect consumes its own tab-local attribution. Never put identity in a URL.
const STRIPE_PAYWALL_KEY = "freereaderStripePaywall";

export function rememberPaywall(wall: Paywall, plan: EnhancedPlanId, destination: "auth" | "stripe") {
  try {
    sessionStorage.setItem(destination === "auth" ? AUTH_PAYWALL_KEY : STRIPE_PAYWALL_KEY,
      JSON.stringify({ ...wall, plan, at: Date.now() }));
  } catch { /* Best effort. */ }
}

function takePaywall(key: string) {
  try {
    const raw = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    if (!raw) return;
    const { trigger, paywall_id, plan, at } = JSON.parse(raw);
    if (typeof trigger !== "string" || !Object.hasOwn(placements, trigger) || !isEnhancedPlan(plan)
      || typeof paywall_id !== "string" || !/^[0-9a-f-]{36}$/i.test(paywall_id)
      || typeof at !== "number" || Date.now() - at > 86_400_000) return;
    return { wall: { trigger: trigger as PaywallTrigger, paywall_id }, plan };
  } catch { return; }
}

export function resumePaywall(plan: EnhancedPlanId) {
  const pending = takePaywall(AUTH_PAYWALL_KEY);
  return pending?.plan === plan ? pending.wall : undefined;
}

export function trackCheckoutReturn(result: string | null) {
  if (result !== "success" && result !== "cancelled") return;
  const pending = takePaywall(STRIPE_PAYWALL_KEY);
  // Only the signed webhook can establish a successful purchase.
  if (pending && result === "cancelled") trackPaywall(pending.wall, "checkout_cancelled", pending.plan);
}
