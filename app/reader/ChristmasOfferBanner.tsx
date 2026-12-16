"use client";

import ChristmasCountdown from "../components/ChristmasCountdown";
import GoldOfferTooltip from "../components/GoldOfferTooltip";
import styles from "./reader.module.css";

export default function ChristmasOfferBanner({ onClaim }: { onClaim: () => void }) {
  return <section className={styles.monthlyOfferBanner} aria-label="FreeReader Gold Christmas offer">
    <div className={styles.monthlyOfferCopy}>
      <span className={styles.kicker}><span aria-hidden="true">❄ </span>Christmas offer · Ends Dec 31 at 11:59 p.m. PT</span>
      <h2 className={styles.monthlyOfferHeadline}>Try <GoldOfferTooltip /> free for 1 month</h2>
    </div>
    <div className={styles.monthlyOfferActions}>
      <ChristmasCountdown className={styles.monthlyOfferTimer} />
      <button type="button" onClick={onClaim}>Get FreeReader for free</button>
    </div>
  </section>;
}
