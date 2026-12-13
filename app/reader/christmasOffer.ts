export const CHRISTMAS_OFFER_START = Date.parse("2026-12-01T00:00:00-08:00");
export const CHRISTMAS_OFFER_END = Date.parse("2027-01-01T00:00:00-08:00");

export function christmasOfferLive(now: number): boolean {
  return now >= CHRISTMAS_OFFER_START && now < CHRISTMAS_OFFER_END;
}

export function offerCountdown(now: number): string {
  const remaining = Math.max(0, Math.ceil((CHRISTMAS_OFFER_END - now) / 1000));
  const days = Math.floor(remaining / 86_400);
  const hours = Math.floor(remaining % 86_400 / 3_600);
  const minutes = Math.floor(remaining % 3_600 / 60);
  const seconds = remaining % 60;
  return `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}
