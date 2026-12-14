import fs from "node:fs/promises";
import path from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatPostDate, getPublishedPosts, renderMarkdown } from "@/lib/blog";
import styles from "../../blog.module.css";

export const dynamic = "force-dynamic";

type LocalPreview = {
  title: string;
  excerpt: string;
  category: string;
  author: string;
  readTime: number;
  date: string;
  file: string;
};

const LOCAL_PREVIEWS: Record<string, LocalPreview> = {
  "best-text-to-speech-apps-2027": {
    title: "The Best Text-to-Speech Apps in 2027",
    excerpt: "We compared Speechify, FreeReader, ElevenReader, NaturalReader, Voice Dream Reader, and Readwise Reader for the best Text-to-Speech apps for 2027.",
    category: "Guides",
    author: "Parker Stevens",
    readTime: 7,
    date: "2026-12-14",
    file: "best-text-to-speech-apps-2027.md",
  },
};

function isLocalPreviewEnabled(): boolean {
  return process.env.NODE_ENV !== "production";
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 10h11M11 5l5 5-5 5" />
    </svg>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  if (!isLocalPreviewEnabled()) return { title: "Article not found" };
  const preview = LOCAL_PREVIEWS[(await params).slug];
  return preview
    ? { title: preview.title, description: preview.excerpt, robots: { index: false, follow: false } }
    : { title: "Article not found" };
}

export default async function LocalBlogPreviewPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!isLocalPreviewEnabled()) notFound();
  const { slug } = await params;
  const preview = LOCAL_PREVIEWS[slug];
  if (!preview) notFound();

  let content: string;
  try {
    content = await fs.readFile(path.join(process.cwd(), "articles", preview.file), "utf8");
  } catch {
    notFound();
  }

  const related = await getPublishedPosts()
    .then((posts) => posts.slice(0, 3))
    .catch(() => []);

  return (
    <main className={styles.page}>
      <article className={styles.article}>
        <div className="wrap">
          <div className={styles.previewNotice} role="status">
            Local draft preview. This page is only available in development and is not published.
          </div>
          <nav className={styles.breadcrumb} aria-label="Breadcrumb">
            <Link href="/blog">Blog</Link>
            <span aria-hidden="true">/</span>
            <span>{preview.category}</span>
          </nav>

          <header className={styles.articleHeader}>
            <span className={styles.category}>{preview.category}</span>
            <h1>{preview.title}</h1>
            <p className={styles.articleLead}>{preview.excerpt}</p>
            <div className={styles.articleMeta}>
              <span>By {preview.author}</span>
              <span className={styles.dot} />
              <span>{formatPostDate(preview.date)}</span>
              <span className={styles.dot} />
              <span>{preview.readTime} min read</span>
            </div>
          </header>

          <div className={styles.prose} dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} />

          <div className={styles.articleFooter}>
            <Link className={`text-link ${styles.backLink}`} href="/blog"><ArrowIcon /> Back to all articles</Link>
          </div>
        </div>
      </article>

      {related.length > 0 && (
        <section className={`wrap ${styles.related}`} aria-labelledby="related-heading">
          <h2 id="related-heading" className={styles.sectionHeading}>Keep reading</h2>
          <div className={styles.grid}>
            {related.map((item) => (
              <Link className={styles.card} href={`/blog/${item.slug}`} key={item.id}>
                <div className={styles.cardBody}>
                  {item.category && <span className={styles.category}>{item.category}</span>}
                  <h3>{item.title}</h3>
                  <p>{item.excerpt}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className={styles.cta}>
        <div className="wrap">
          <h2>Listen to this article.</h2>
          <p>Paste any link or upload a document, then hear it read aloud in a natural voice.</p>
          <Link className="button" href="/reader">Open audiobook reader <ArrowIcon /></Link>
        </div>
      </section>
    </main>
  );
}
