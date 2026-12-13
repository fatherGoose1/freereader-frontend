"use client";

import { useEffect, useState } from "react";
import { offerCountdown } from "../reader/christmasOffer";

export default function ChristmasCountdown({ className }: { className?: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  return <span className={className} role="timer" aria-label="Time remaining for the Christmas offer">{offerCountdown(now)}</span>;
}
