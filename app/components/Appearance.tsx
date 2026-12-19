"use client";

import { useSyncExternalStore } from "react";

export type AppTheme = "light" | "dark";

function subscribe(update: () => void) {
  window.addEventListener("appearancechange", update);
  return () => window.removeEventListener("appearancechange", update);
}

function changeTheme(theme: AppTheme) {
  document.documentElement.dataset.appearance = theme;
  try { localStorage.setItem("freereader-app-theme", theme); } catch { /* Still usable without storage. */ }
  window.dispatchEvent(new Event("appearancechange"));
}

export function useAppearance() {
  const theme = useSyncExternalStore<AppTheme>(
    subscribe,
    () => document.documentElement.dataset.appearance === "light" ? "light" : "dark",
    () => "dark",
  );
  return [theme, changeTheme] as const;
}

export function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

export function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20.2 14.1A8.4 8.4 0 0 1 9.9 3.8 8.5 8.5 0 1 0 20.2 14.1Z" />
    </svg>
  );
}

export function ThemeToggle({ className }: { className: string }) {
  const [theme, change] = useAppearance();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" className={className} onClick={() => change(next)}
      aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}>
      {next === "light" ? <SunIcon /> : <MoonIcon />}
      <span>{next === "light" ? "Light" : "Dark"} mode</span>
    </button>
  );
}
