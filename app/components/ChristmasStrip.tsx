"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseClient } from "../reader/supabase";
import { fetchUsage } from "../reader/usage";
import { useChristmasOfferLive } from "../reader/useChristmasOfferLive";
import { usePasswordRecovery } from "./PasswordRecovery";
import GoldOfferTooltip from "./GoldOfferTooltip";
import ChristmasCountdown from "./ChristmasCountdown";

export default function ChristmasStrip() {
  const pathname = usePathname();
  const live = useChristmasOfferLive();
  const { suppressPromotions } = usePasswordRecovery();
  const enabled = pathname === "/" && live && !suppressPromotions;
  const [eligible, setEligible] = useState(false);

  useEffect(() => {
    if (!enabled) { setEligible(false); return; }
    const client = supabaseClient();
    if (!client) { setEligible(true); return; }
    let revision = 0;
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      const current = ++revision;
      setEligible(!session);
      if (!session) return;
      void fetchUsage(session.access_token).then((usage) => {
        if (current === revision) setEligible(usage.plan === "free" && usage.christmas_trial_eligible === true);
      }).catch(() => { /* Keep the offer hidden if eligibility could not be verified. */ });
    });
    return () => { revision++; data.subscription.unsubscribe(); };
  }, [enabled]);

  if (!enabled || !eligible) return null;
  return <aside className="christmas-strip" aria-label="FreeReader Gold Christmas offer">
    <span><strong><span aria-hidden="true">❄ </span>Christmas offer:</strong> Get 1 month free on <GoldOfferTooltip />. Ends Dec 31.</span>
    <ChristmasCountdown />
    <Link href="/reader/audiobooks?offer=christmas">Get FreeReader for free <span aria-hidden="true">→</span></Link>
  </aside>;
}
