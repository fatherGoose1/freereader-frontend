import { createClient } from "@supabase/supabase-js";

export type BlogPost = {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string;
  cover_image_url: string | null;
  author_name: string;
  category: string | null;
  read_time_minutes: number | null;
  status: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type BlogPostSummary = Pick<
  BlogPost,
  "id" | "slug" | "title" | "excerpt" | "cover_image_url" | "author_name" | "category" | "read_time_minutes" | "published_at" | "updated_at"
>;

const SUMMARY_COLUMNS = "id,slug,title,excerpt,cover_image_url,author_name,category,read_time_minutes,published_at,updated_at";

// Anonymous key only: public blog routes obey the same publication RLS as readers.
function publicBlogClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("The blog is not configured.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function getPublishedPosts(): Promise<BlogPostSummary[]> {
  const { data, error } = await publicBlogClient()
    .from("blog_posts")
    .select(SUMMARY_COLUMNS)
    .eq("status", "published")
    .order("published_at", { ascending: false, nullsFirst: false });
  if (error) throw error;
  return data as BlogPostSummary[];
}

export async function getPublishedPost(slug: string): Promise<BlogPost | null> {
  const { data, error } = await publicBlogClient()
    .from("blog_posts")
    .select("*")
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  return data as BlogPost | null;
}

export function formatPostDate(value: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function renderInline(text: string): string {
  return escapeHtml(text)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

function parseTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const cells = parseTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function renderFigure(src: string, alt: string, caption: string | undefined, href?: string): string {
  const img = `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" />`;
  const media = href ? `<a href="${escapeHtml(href)}">${img}</a>` : img;
  const figcaption = caption ? `<figcaption>${renderInline(caption)}</figcaption>` : "";
  return `<figure class="blog-figure">${media}${figcaption}</figure>`;
}

// Minimal, dependency-free renderer for the markdown subset used by blog posts.
export function renderMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const html: string[] = [];
  let paragraph: string[] = [];
  let listType: "ul" | "ol" | null = null;

  const flushParagraph = () => {
    if (paragraph.length) {
      html.push(`<p>${renderInline(paragraph.join(" "))}</p>`);
      paragraph = [];
    }
  };
  const closeList = () => {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  };

  for (let index = 0; index < lines.length; index++) {
    const trimmed = lines[index].trim();
    if (!trimmed) {
      flushParagraph();
      closeList();
      continue;
    }
    if (/^(?:---+|___+|\*\*\*+)$/.test(trimmed)) {
      flushParagraph();
      closeList();
      html.push("<hr />");
      continue;
    }
    const linkedImage = trimmed.match(/^\[!\[([^\]]*)\]\(((?:https?:\/\/|\/)[^)\s]*)(?:\s+"([^"]*)")?\)\]\(((?:https?:\/\/|\/)[^\s)]*)\)$/);
    const image = trimmed.match(/^!\[([^\]]*)\]\(((?:https?:\/\/|\/)[^)\s]*)(?:\s+"([^"]*)")?\)$/);
    if (linkedImage || image) {
      flushParagraph();
      closeList();
      const match = linkedImage ?? image!;
      html.push(renderFigure(match[2], match[1], match[3], linkedImage ? match[4] : undefined));
      continue;
    }
    if (trimmed.includes("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1])) {
      flushParagraph();
      closeList();
      const header = parseTableRow(trimmed);
      index += 1;
      const rows: string[][] = [];
      while (index + 1 < lines.length && lines[index + 1].trim() && lines[index + 1].includes("|")) {
        rows.push(parseTableRow(lines[index + 1]));
        index += 1;
      }
      const headHtml = header.map((cell) => `<th scope="col">${renderInline(cell)}</th>`).join("");
      const bodyHtml = rows
        .map((row) => `<tr>${header.map((_, cellIndex) => `<td>${renderInline(row[cellIndex] ?? "")}</td>`).join("")}</tr>`)
        .join("");
      html.push(`<div class="blog-table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`);
      continue;
    }
    const heading = trimmed.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (heading) {
      flushParagraph();
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      continue;
    }
    const unordered = trimmed.match(/^[-*+]\s+(.+)$/);
    const ordered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      const type = unordered ? "ul" : "ol";
      if (listType !== type) {
        closeList();
        html.push(`<${type}>`);
        listType = type;
      }
      html.push(`<li>${renderInline((unordered ?? ordered)![1])}</li>`);
      continue;
    }
    const quote = trimmed.match(/^>\s?(.*)$/);
    if (quote) {
      flushParagraph();
      closeList();
      html.push(`<blockquote>${renderInline(quote[1])}</blockquote>`);
      continue;
    }
    paragraph.push(trimmed);
  }
  flushParagraph();
  closeList();
  return html.join("\n");
}
