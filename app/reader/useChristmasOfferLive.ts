"use client";

import { useEffect, useState } from "react";
import { CHRISTMAS_OFFER_START, CHRISTMAS_OFFER_END, christmasOfferLive } from "./christmasOffer";

export function useChristmasOfferLive() {
  const [live, setLive] = useState(false);
  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const now = Date.now();
      setLive(christmasOfferLive(now));
      const next = now < CHRISTMAS_OFFER_START ? CHRISTMAS_OFFER_START : CHRISTMAS_OFFER_END;
      if (next > now) timer = window.setTimeout(refresh, Math.min(2_147_483_647, next - now));
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => { window.clearTimeout(timer); window.removeEventListener("focus", refresh); };
  }, []);
  return live;
}
