import type { CSSProperties } from "react";
import Link from "next/link";
import AppDownloadButtons from "./AppDownloadButtons";
import FlowCanvas from "./FlowCanvas";
import { SOURCES, SourceGlyph, nodePercentPosition } from "./sourceVisuals";
import styles from "./hubHero.module.css";

export default function HubHero() {
  return (
    <section className={styles.hero} aria-labelledby="hero-heading">
      <div className={styles.backdrop} aria-hidden="true">
        <i />
        <i />
      </div>
      <div className={styles.wrap}>
        <div className={styles.copy}>
          <h1 id="hero-heading">
            <span>Anything on the internet</span>{" "}
            <span className={styles.gradientLine}>read aloud.</span>
          </h1>
          <h2 className={styles.subheading}>Stream your files, articles, PDFs, RSS feeds, and listen to them as audiobooks.</h2>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/reader/audiobooks">
              Open FreeReader
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 10h11M11 5l5 5-5 5" />
              </svg>
            </Link>
            <AppDownloadButtons only={["ios"]} />
            <Link className={styles.secondary} href="#demo">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="8" />
                <path d="M8.4 7.1v5.8l4.7-2.9-4.7-2.9Z" fill="currentColor" stroke="none" />
              </svg>
              Hear a sample
            </Link>
          </div>
        </div>

        <div className={styles.visual}>
          <div
            className={styles.stage}
            role="img"
            aria-label="Light particles flowing from Google Drive, OneDrive, SharePoint, Dropbox, RSS feeds, articles, EPUBs, PDFs, textbooks, and reports into an animated audio waveform."
          >
            <FlowCanvas className={styles.canvas} />
            {SOURCES.map((source, index) => {
              const position = nodePercentPosition(index);
              return (
                <div
                  key={source.id}
                  className={styles.node}
                  style={{
                    left: `${position.x}%`,
                    top: `${position.y}%`,
                    "--source-color": source.color,
                  } as CSSProperties}
                  aria-hidden="true"
                >
                  <span className={styles.orb}>
                    <SourceGlyph id={source.id} />
                  </span>
                  <span className={styles.label}>{source.label}</span>
                </div>
              );
            })}
          </div>

          <ul className={styles.stats} aria-label="FreeReader in numbers">
            <li>
              <strong>50,000+</strong> users
            </li>
            <li>
              <strong>10 million</strong> hours of audio generated
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
