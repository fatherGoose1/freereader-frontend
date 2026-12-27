"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import EmailAuthForm from "../reader/EmailAuthForm";
import { isPasswordRecoveryUrl, recoveryReturnPath, rememberRecoveryCompletion, takeRecoveryCompletion } from "../reader/passwordRecovery";
import { passwordRecoveryClient, RECOVERY_STORAGE_KEY } from "../reader/recoveryClient";
import { supabaseClient } from "../reader/supabase";
import { AUTH_PAYWALL_KEY, GOLD_OFFER_RETURN_KEY } from "../reader/goldOffer";
import styles from "../reader/reader.module.css";

const RecoveryContext = createContext({ active: false, suppressPromotions: false });
export const usePasswordRecovery = () => useContext(RecoveryContext);

export default function PasswordRecovery({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [stage, setStage] = useState<"none" | "loading" | "reset" | "signin" | "expired">("none");
  const [suppressPromotions, setSuppressPromotions] = useState(false);
  const [email, setEmail] = useState("");
  const returnTo = useRef("/reader/audiobooks");
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!isPasswordRecoveryUrl(url)) {
      if (takeRecoveryCompletion(url)) setSuppressPromotions(true);
      return;
    }
    setSuppressPromotions(true);
    try {
      for (const key of ["freereaderUpgradePlan", AUTH_PAYWALL_KEY, GOLD_OFFER_RETURN_KEY, "freereader-gold-offer-opt-in-pending"]) sessionStorage.removeItem(key);
    } catch { /* Storage may be unavailable. */ }
    returnTo.current = recoveryReturnPath(url);
    if (url.searchParams.get("recovery") === "signin") { setStage("signin"); return; }
    setStage("loading");
    const client = passwordRecoveryClient();
    if (!client) { setStage("expired"); return; }
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event !== "INITIAL_SESSION" && event !== "PASSWORD_RECOVERY") return;
      if (!session) { setStage("expired"); return; }
      setEmail(session.user.email ?? "");
      setStage("reset");
      const callback = new URL(window.location.pathname, window.location.origin);
      callback.searchParams.set("recovery", "1");
      callback.searchParams.set("next", returnTo.current);
      window.history.replaceState(window.history.state, "", callback.pathname + callback.search);
    });
    return () => data.subscription.unsubscribe();
  }, [pathname]);

  useEffect(() => {
    if (stage === "none") return;
    dialog.current?.querySelector<HTMLInputElement>("input")?.focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)") ?? []);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", trapFocus);
    return () => document.removeEventListener("keydown", trapFocus);
  }, [stage]);

  async function passwordUpdated() {
    // The recovery client never signs the app in. Discard its credentials and
    // any existing app session before offering a fresh password sign-in.
    await Promise.all([passwordRecoveryClient()!.auth.signOut({ scope: "local" }), supabaseClient()?.auth.signOut({ scope: "local" })]);
    passwordRecoveryClient()!.auth.stopAutoRefresh();
    try { sessionStorage.removeItem(RECOVERY_STORAGE_KEY); } catch { /* Storage may be unavailable. */ }
    const callback = new URL(window.location.pathname, window.location.origin);
    callback.searchParams.set("recovery", "signin");
    callback.searchParams.set("next", returnTo.current);
    window.history.replaceState(window.history.state, "", callback.pathname + callback.search);
    setStage("signin");
  }

  function signedIn() {
    rememberRecoveryCompletion(returnTo.current);
    window.location.replace(returnTo.current);
  }

  const active = stage !== "none";
  return <RecoveryContext.Provider value={{ active, suppressPromotions }}>
    <div inert={active || undefined}>{children}</div>
    {active && <div className={styles.modalBackdrop}>
      <div className={`${styles.modal} ${styles.goldModal}`} role="dialog" aria-modal="true" aria-labelledby="password-recovery-title" ref={dialog}>
        <h2 id="password-recovery-title">{stage === "reset" ? "Set a new password" : stage === "signin" ? "Sign in with your new password" : stage === "expired" ? "Request a new reset link" : "Checking your reset link…"}</h2>
        {stage === "reset" && <EmailAuthForm key="reset" recovery onPasswordUpdated={passwordUpdated} />}
        {stage === "signin" && <EmailAuthForm key="signin" initialEmail={email}
          initialMessage="Password updated. Sign in with your new password to continue." onSignedIn={signedIn} returnTo={returnTo.current} />}
        {stage === "expired" && <>
          <p role="alert">This reset link is invalid or has expired. Request a new link below.</p>
          <EmailAuthForm key="expired" initialMode="forgot" returnTo={returnTo.current} />
        </>}
      </div>
    </div>}
  </RecoveryContext.Provider>;
}
