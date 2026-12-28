"use client";

import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabaseClient } from "./supabase";
import { fetchPlanPrice, startCheckout, type PlanPrice } from "./billing";
import { rememberPaywall, trackPaywall, type Paywall } from "./paywall";
import { AUTH_PAYWALL_KEY } from "./goldOffer";
import {
  dailySignupCount,
  enhancedPerMonthLabel,
  enhancedTotalLabel,
  ENHANCED_FEATURES,
  ENHANCED_PLANS,
  ENHANCED_TRIAL_DAYS,
  ENHANCED_TIER_NAME,
  type EnhancedInterval,
} from "./enhanced";
import ReaderIcon from "./ReaderIcon";
import OAuthButton from "./OAuthButton";
import styles from "./reader.module.css";

export default function GoldDialog({ session, wall, onClose, initialInterval = "yearly", initialError = "", onChristmasTrial, showTrial = true, onFreeSignIn }: {
  wall: Paywall;
  session: Session | null; onClose: () => void; initialInterval?: EnhancedInterval; initialError?: string;
  onChristmasTrial?: () => void; showTrial?: boolean;
  onFreeSignIn: () => void;
}) {
  const [interval, setInterval] = useState<EnhancedInterval>(initialInterval);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [signupCount, setSignupCount] = useState<number | null>(null);
  const [prices, setPrices] = useState<Partial<Record<EnhancedInterval, PlanPrice>>>({});
  const [priceErrors, setPriceErrors] = useState<Partial<Record<EnhancedInterval, boolean>>>({});
  const price = prices[interval];
  const guestLimit = !session && wall.trigger === "daily_listening_limit_reached";
  const trialLabel = onChristmasTrial ? "1-month free trial" : `${ENHANCED_TRIAL_DAYS}-day free trial`;
  const viewed = useRef(false);
  const failedPrices = useRef(new Set<EnhancedInterval>());

  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    trackPaywall(wall, "paywall_viewed", ENHANCED_PLANS[initialInterval]);
  }, [wall, initialInterval]);

  useEffect(() => {
    if (!priceErrors[interval] || failedPrices.current.has(interval)) return;
    failedPrices.current.add(interval);
    trackPaywall(wall, "pricing_failed", ENHANCED_PLANS[interval]);
  }, [wall, interval, priceErrors]);

  function choose(next: EnhancedInterval) {
    if (interval === next) return;
    trackPaywall(wall, "paywall_plan_selected", ENHANCED_PLANS[next]);
    setInterval(next);
  }

  useEffect(() => {
    let timer = 0;
    function refresh() {
      const now = Date.now();
      setSignupCount(dailySignupCount(new Date(now)));
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 86_400_000 - now % 86_400_000);
    }
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    let active = true;
    for (const chosen of ["yearly", "monthly"] as const) {
      void fetchPlanPrice(ENHANCED_PLANS[chosen]).then((result) => {
        if (result.interval !== (chosen === "yearly" ? "year" : "month")) throw new Error("invalid_plan_price");
        if (active) setPrices((previous) => ({ ...previous, [chosen]: result }));
      }).catch(() => {
        if (active) setPriceErrors((previous) => ({ ...previous, [chosen]: true }));
      });
    }
    return () => { active = false; };
  }, []);

  async function subscribe(provider: "google" | "apple" = "google") {
    if (!price || busy) return;
    const plan = ENHANCED_PLANS[interval];
    trackPaywall(wall, interval === "yearly" && showTrial ? "start_trial" : "purchase", plan);
    if (interval === "yearly" && onChristmasTrial) return onChristmasTrial();
    setBusy(true);
    setError("");
    let checkingOut = false;
    try {
      const supabase = supabaseClient();
      if (!supabase) throw new Error("Sign-in is unavailable right now.");
      const { data } = await supabase.auth.getSession();
      if (session ?? data.session) {
        const token = (session ?? data.session)!.access_token;
        checkingOut = true;
        window.location.assign(await startCheckout(token, plan, wall));
        return;
      }
      // Remember the chosen interval so checkout resumes after the OAuth round trip.
      trackPaywall(wall, "sign_in_required", plan);
      rememberPaywall(wall, plan, "auth");
      let redirectTo = `${window.location.origin}/reader/audiobooks`;
      try { sessionStorage.setItem("freereaderUpgradePlan", ENHANCED_PLANS[interval]); }
      catch { redirectTo += `?upgrade=${ENHANCED_PLANS[interval]}`; }
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo },
      });
      if (signInError) throw signInError;
    } catch (reason) {
      if (!checkingOut) trackPaywall(wall, "sign_in_failed", plan);
      try {
        sessionStorage.removeItem("freereaderUpgradePlan");
        sessionStorage.removeItem(AUTH_PAYWALL_KEY);
      } catch { /* unavailable */ }
      setError(reason instanceof Error && reason.message === "Sign-in is unavailable right now."
        ? reason.message : reason instanceof Error && reason.message === "manage_apple_subscription"
          ? "Your Gold subscription is managed through Apple. Manage it in iPhone Settings → Subscriptions."
          : "Couldn't open checkout. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className={styles.modalBackdrop} onMouseDown={onClose}>
      <div
        className={`${styles.modal} ${styles.goldModal}`}
        role="dialog"
        aria-modal="true"
        aria-label={`Upgrade to ${ENHANCED_TIER_NAME}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className={styles.goldClose} type="button" aria-label="Close" onClick={onClose}><ReaderIcon name="close" /></button>
        <h2>{ENHANCED_TIER_NAME}</h2>
        {guestLimit && <p>You’ve reached today’s 15-minute guest limit. Get unlimited listening with Gold.</p>}
        {!guestLimit && signupCount !== null && <p className={styles.goldSignupBadge}>
          {signupCount} SIGNUPS IN THE LAST 24 HOURS
        </p>}

        {!guestLimit && <ul className={styles.goldFeatures}>
          {ENHANCED_FEATURES.map((feature) => (
            <li key={feature.title}>
              <span className={styles.goldCrown}><ReaderIcon name="crown" /></span>
              <span><strong>{feature.title}</strong></span>
            </li>
          ))}
        </ul>}

        <div className={styles.goldToggle} role="group" aria-label="Billing interval">
          <button type="button" aria-pressed={interval === "yearly"} onClick={() => choose("yearly")}>Yearly {showTrial && <small>{trialLabel}</small>}</button>
          <button type="button" aria-pressed={interval === "monthly"} onClick={() => choose("monthly")}>Monthly</button>
        </div>

        <div className={styles.goldPrice}>
          <strong>{price ? enhancedPerMonthLabel(price.amount_cents, interval) : "—"}</strong>
          <span>{price ? (interval === "yearly" ? `per month, billed ${enhancedTotalLabel(price.amount_cents)} yearly` : "per month, billed monthly") : "Loading price…"}</span>
        </div>

        {error && <p className={styles.goldError} role="alert">{error}</p>}
        {priceErrors[interval] && <p className={styles.goldError} role="alert">Pricing is unavailable. Please try again later.</p>}

        <button className={`${styles.primaryAction} ${styles.goldCta}`} type="button" disabled={busy || !price} onClick={() => void subscribe()}>
          {busy ? "Opening checkout…" : interval === "yearly" && showTrial ? `Start ${trialLabel}` : `Get ${ENHANCED_TIER_NAME}`}
        </button>
        {guestLimit ? <>
          <div className={styles.emailAuthDivider}>Or listen free for 1 hour a day</div>
          <OAuthButton provider="google" disabled={busy} onClick={onFreeSignIn}>Sign in with Google</OAuthButton>
        </> : !session && !(onChristmasTrial && interval === "yearly") && <OAuthButton provider="apple" disabled={busy || !price} onClick={() => void subscribe("apple")}>Continue with Apple</OAuthButton>}
      </div>
    </div>
  );
}
