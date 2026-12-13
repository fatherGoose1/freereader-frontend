"use client";

import { useId, useState } from "react";
import { ENHANCED_FEATURES } from "../reader/enhanced";
import styles from "../reader/reader.module.css";

export default function GoldOfferTooltip() {
  const id = useId();
  const [open, setOpen] = useState(false);

  return <span className={styles.monthlyOfferGold} data-open={open} onBlur={() => setOpen(false)}>
    <button type="button" className={styles.monthlyOfferGoldTrigger} aria-describedby={id} onClick={() => setOpen((value) => !value)}>
      FreeReader Gold
    </button>
    <span id={id} className={styles.monthlyOfferTooltip} role="tooltip">
      <span className={styles.monthlyOfferTooltipTitle}>Everything included</span>
      <span className={styles.monthlyOfferFeatureList}>
        {ENHANCED_FEATURES.map((feature) => <span key={feature.title}><span aria-hidden="true">✦</span>{feature.title}</span>)}
      </span>
    </span>
  </span>;
}
