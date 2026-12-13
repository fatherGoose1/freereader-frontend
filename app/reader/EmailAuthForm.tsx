"use client";

import { useState, type FormEvent } from "react";
import { supabaseClient } from "./supabase";
import { passwordRecoveryClient } from "./recoveryClient";
import { passwordResetRedirect } from "./passwordRecovery";
import styles from "./reader.module.css";

type Mode = "sign-in" | "sign-up" | "confirm" | "forgot" | "recovery";

export default function EmailAuthForm({ recovery = false, offer, initialEmail = "", initialMessage = "", initialMode = "sign-in", returnTo,
  onPasswordUpdated, onSignedIn }: {
  recovery?: boolean; offer?: "christmas"; initialEmail?: string; initialMessage?: string; initialMode?: "sign-in" | "forgot";
  returnTo?: string; onPasswordUpdated?: () => Promise<void>; onSignedIn?: () => void;
}) {
  const [mode, setMode] = useState<Mode>(recovery ? "recovery" : initialMode);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(initialMessage);
  const currentMode = recovery ? "recovery" : mode;

  function switchMode(next: Mode) {
    setMode(next);
    setPassword("");
    setCode("");
    setError("");
    setMessage("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = supabaseClient();
    if (!client || busy) { if (!client) setError("Email sign-in is unavailable right now."); return; }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const emailRedirectTo = `${window.location.origin}/reader/audiobooks${offer ? `?offer=${offer}` : ""}`;
      if (currentMode === "sign-up") {
        const { data, error: authError } = await client.auth.signUp({
          email: email.trim(), password,
          options: { emailRedirectTo },
        });
        if (authError) throw authError;
        if (data.session) setMessage("Account created. You're signed in.");
        else {
          setPassword("");
          setMode("confirm");
          setMessage("Check your email for a confirmation code or link.");
        }
      } else if (currentMode === "confirm") {
        const { error: authError } = await client.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "signup" });
        if (authError) throw authError;
        setMessage("Email confirmed. You're signed in.");
      } else if (currentMode === "forgot") {
        const { error: authError } = await client.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: passwordResetRedirect(new URL(returnTo ?? window.location.href, window.location.origin)),
        });
        if (authError) throw authError;
        setMessage("If this address has an account, check your email for a password reset link.");
      } else if (currentMode === "recovery") {
        const recoveryClient = passwordRecoveryClient();
        if (!recoveryClient) throw new Error("Password reset is unavailable right now.");
        const { error: authError } = await recoveryClient.auth.updateUser({ password });
        if (authError) throw authError;
        setPassword("");
        await onPasswordUpdated?.();
      } else {
        const { error: authError } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        onSignedIn?.();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className={styles.emailAuth}>
    <form onSubmit={(event) => void submit(event)}>
      {currentMode !== "recovery" && <label className={styles.fieldLabel}>Email address
        <input type="email" autoComplete="email" required readOnly={currentMode === "confirm"} value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>}
      {currentMode === "confirm" && <label className={styles.fieldLabel}>Confirmation code
        <input type="text" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(event) => setCode(event.target.value)} />
      </label>}
      {currentMode !== "forgot" && currentMode !== "confirm" && <label className={styles.fieldLabel}>{currentMode === "recovery" ? "New password" : "Password"}
        <input type="password" autoComplete={currentMode === "sign-in" ? "current-password" : "new-password"}
          required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} />
      </label>}
      {error && <p role="alert" className={styles.emailAuthError}>{error}</p>}
      {message && <p role="status">{message}</p>}
      <button className={styles.primaryAction} type="submit" disabled={busy}>
        {busy ? "Please wait…" : currentMode === "sign-up" ? "Create account" : currentMode === "confirm" ? "Confirm email" : currentMode === "forgot" ? "Send reset link" : currentMode === "recovery" ? "Save new password" : "Sign in with email"}
      </button>
    </form>
    {!recovery && <div className={styles.emailAuthLinks}>
      {currentMode !== "sign-in" && <button type="button" onClick={() => switchMode("sign-in")}>Sign in</button>}
      {currentMode !== "sign-up" && currentMode !== "confirm" && <button type="button" onClick={() => switchMode("sign-up")}>Create an account</button>}
      {currentMode !== "forgot" && <button type="button" onClick={() => switchMode("forgot")}>Forgot password?</button>}
    </div>}
  </div>;
}
