import { SourceGlyph, type SourceId } from "./sourceVisuals";
import styles from "./sourcesSection.module.css";

const cloudProviders: { id: SourceId; name: string }[] = [
  { id: "drive", name: "Google Drive" },
  { id: "onedrive", name: "OneDrive" },
  { id: "sharepoint", name: "SharePoint" },
  { id: "dropbox", name: "Dropbox" },
];

const formats: { id: SourceId; name: string }[] = [
  { id: "epub", name: "EPUBs" },
  { id: "pdf", name: "PDFs" },
  { id: "textbooks", name: "Textbooks" },
  { id: "reports", name: "Reports" },
];

export default function SourcesSection() {
  return (
    <section className={styles.section} id="sources" aria-labelledby="sources-heading">
      <div className={`wrap ${styles.inner}`}>
        <div className={styles.head}>
          <h2 id="sources-heading">
            Listen to every one of your documents <em>across the internet.</em>
          </h2>
        </div>

        <div className={styles.grid}>
          <article className={`${styles.card} ${styles.cloudCard}`}>
            <div className={styles.cardEyebrow}>
              <span className={styles.eyebrowDot} aria-hidden="true" />
              Cloud &amp; work
            </div>
            <h3>Bring in all your files automatically.</h3>
            <p>Import from Google Drive, OneDrive, Dropbox, and more.</p>
            <div className={styles.tileGrid}>
              {cloudProviders.map((provider) => (
                <div className={styles.tile} key={provider.id}>
                  <span className={`${styles.iconWell} ${styles.iconWellDrive}`}>
                    <SourceGlyph id={provider.id} />
                  </span>
                  <strong>{provider.name}</strong>
                </div>
              ))}
            </div>
          </article>

          <article className={`${styles.card} ${styles.feedCard}`}>
            <div className={styles.cardEyebrow}>
              <span className={`${styles.eyebrowDot} ${styles.eyebrowDotWarm}`} aria-hidden="true" />
              Feeds &amp; web
            </div>
            <h3>Subscribe to articles and RSS feeds</h3>
            <p>New posts and blogs sync automatically.</p>
            <div className={styles.feedList}>
              <div className={styles.feedRow}>
                <span className={`${styles.iconWell} ${styles.iconWellWarm}`}>
                  <SourceGlyph id="rss" />
                </span>
                <strong>RSS feeds</strong>
              </div>
              <div className={styles.feedRow}>
                <span className={`${styles.iconWell} ${styles.iconWellViolet}`}>
                  <SourceGlyph id="articles" />
                </span>
                <strong>Articles</strong>
              </div>
            </div>
          </article>

          <article className={`${styles.card} ${styles.formatsCard}`}>
            <div className={styles.cardEyebrow}>
              <span className={`${styles.eyebrowDot} ${styles.eyebrowDotCyan}`} aria-hidden="true" />
              Books &amp; documents
            </div>
            <h3>Import any file like a textbook or PDF.</h3>
            <p>Listen to your files as audiobooks for fast and efficient reading.</p>
            <div className={styles.tileGrid}>
              {formats.map((format) => (
                <div className={styles.tile} key={format.id}>
                  <span className={`${styles.iconWell} ${styles.iconWellDocs}`}>
                    <SourceGlyph id={format.id} />
                  </span>
                  <strong>{format.name}</strong>
                </div>
              ))}
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
