import { telemetryContext } from "./telemetry";
import type { EnhancedPlanId } from "./enhanced";

const API_BASE = (process.env.NEXT_PUBLIC_KOKO_BACKEND_URL
  ?? "https://koko-backend-production-c887.up.railway.app").replace(/\/$/, "");

export interface UsageSummary {
  plan: "free" | "pro" | "premium" | EnhancedPlanId;
  gold_offer_opted_in?: boolean;
  christmas_trial_eligible?: boolean;
  billing_source?: "stripe" | "apple" | "license";
  administrator_account?: boolean;
  period: string;
  budget_seconds: number;
  used_seconds: number;
  remaining_seconds: number;
  daily_used_seconds: number;
  daily_budget_seconds: number;
  daily_remaining_seconds: number;
  premium_voice_budget_seconds: number;
  premium_voice_used_seconds: number;
  premium_voice_remaining_seconds: number;
}

export function installationId(): string {
  return telemetryContext().installation_id;
}

async function readSummary(response: Response): Promise<UsageSummary> {
  if (!response.ok) throw new Error("usage_unavailable");
  return await response.json() as UsageSummary;
}

export function fetchUsage(token: string | null): Promise<UsageSummary> {
  return fetch(
    `/api/reader-usage?installation_id=${encodeURIComponent(installationId())}`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  ).then(readSummary);
}

export function linkInstallation(token: string): Promise<UsageSummary> {
  return fetch(`${API_BASE}/api/v1/freereader/usage/link`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ installation_id: installationId() }),
  }).then(readSummary);
}

export async function optInToGoldOffer(token: string): Promise<void> {
  const response = await fetch(`${API_BASE}/api/v1/freereader/usage/gold-offer-opt-in`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ opted_in: true }),
  });
  if (!response.ok) throw new Error("gold_offer_opt_in_unavailable");
}

// "2 hr 5 min", "48 min", etc.
export function formatRemaining(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (seconds > 0 && !minutes && !hours) return "<1 min";
  if (hours && minutes) return `${hours} hr ${minutes} min`;
  if (hours) return `${hours} hr`;
  return `${minutes} min`;
}
