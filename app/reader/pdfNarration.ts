import type { PDFDocumentProxy, StructTreeNode, TextItem } from "pdfjs-dist/types/src/display/api";
import { normalizeReadingText } from "./parsingText";
import { pdfPageForBlock } from "./nativeText";
import { READING_CHUNK_REVISION } from "./readingChunks";
import type { LibraryBook, ParsedBook } from "./types";
import type { PdfSourceSpan, ReadingKind, ReadingSpan, TextExclusion } from "./readingOptions";

export const PDF_NARRATION_REVISION = 4;

type Run = { item: TextItem; index: number; x: number; y: number; fontSize: number; excluded: boolean; kind?: ReadingKind };
type Line = { runs: Run[]; text: string; y: number; fontSize: number };
type PageText = { page: number; height: number; runs: Run[]; lines: Line[]; bodyFont: number };
export type PdfParagraph = { text: string; readingSpans: ReadingSpan[]; pdfSourceSpans: PdfSourceSpan[]; heading: boolean };

/** Split rows at a supported column gutter, then read each column top-to-bottom. */
function orderedLines(lines: Line[], width: number): Line[] {
  const middle = width / 2;
  const left = lines.filter((line) => line.runs.every((run) => run.x + run.item.width < middle + 8));
  const right = lines.filter((line) => line.runs.every((run) => run.x > middle - 8));
  if (left.length < 5 || right.length < 5) return lines;
  const spanning = lines.filter((line) => !left.includes(line) && !right.includes(line));
  // Full-width headings/notes delimit bands; never weave columns together by row.
  const output: Line[] = [];
  let top = -Infinity;
  for (const boundary of [...spanning, { y: Infinity } as Line]) {
    output.push(...left.filter((line) => line.y > top && line.y < boundary.y),
      ...right.filter((line) => line.y > top && line.y < boundary.y));
    if (boundary.y !== Infinity) output.push(boundary);
    top = boundary.y;
  }
  return output;
}

function paragraphFromLines(lines: Line[], bodyFont: number): PdfParagraph {
  let text = "";
  const points: { item: number; offset: number; kind?: ReadingKind }[] = [];
  for (const [lineIndex, line] of lines.entries()) {
    // Join only explicitly discretionary line-end hyphens; preserve real compounds.
    const priorText = lines[lineIndex - 1]?.runs.at(-1)?.item.str ?? "";
    const splitWord = text.match(/([\p{L}]+)-$/u)?.[1];
    const preserveCompound = splitWord && /^(?:self|well|all|non|pre|post|co|cross|two|three|four|first|second|third|God|Christ|Spirit)$/i.test(splitWord);
    if (splitWord && !preserveCompound && /^\p{Ll}/u.test(line.runs[0]?.item.str ?? "")) { text = text.slice(0, -1); points.pop(); }
    const discretionary = /[\u00ad\u0002]\s*$/.test(priorText) || !!splitWord;
    if (!discretionary && text && !text.endsWith(" ") && !text.endsWith("-")) { text += " "; points.push({ item: -1, offset: 0 }); }
    for (const [runIndex, run] of line.runs.entries()) {
      for (let offset = 0; offset < run.item.str.length; offset++) {
        const value = run.item.str[offset];
        if (value === "\u00ad" || value === "\u0002") {
          // These are discretionary breaks, not spoken characters.
          continue;
        }
        const char = /\s/.test(value) ? " " : value;
        if (char === " " && (!text || text.endsWith(" "))) continue;
        text += char; points.push({ item: run.index, offset, kind: run.kind });
      }
      // Adjacent PDF runs often represent a font change within one word.
      const next = line.runs[runIndex + 1];
      if (next && next.x - (run.x + run.item.width) > run.fontSize * 0.12 && text && !text.endsWith(" ")) {
        text += " "; points.push({ item: -1, offset: 0, kind: run.kind });
      }
    }
  }
  while (text.endsWith(" ")) { text = text.slice(0, -1); points.pop(); }
  const readingSpans: ReadingSpan[] = [], pdfSourceSpans: PdfSourceSpan[] = [];
  for (const [start, point] of points.entries()) {
    if (point.kind) {
      const last = readingSpans.at(-1);
      if (last?.kind === point.kind && last.start + last.length === start) last.length++;
      else readingSpans.push({ start, length: 1, kind: point.kind });
    }
    if (point.item < 0) continue;
    const last = pdfSourceSpans.at(-1);
    if (last?.item === point.item && last.start + last.length === start && last.offset + last.length === point.offset) last.length++;
    else pdfSourceSpans.push({ start, length: 1, item: point.item, offset: point.offset });
  }
  return { text, readingSpans, pdfSourceSpans, heading: lines.every((line) => line.fontSize > bodyFont * 1.12) && text.length < 180 };
}

function typicalFont(runs: Run[]): number {
  const samples = runs.filter((run) => run.fontSize > 0 && /\p{L}/u.test(run.item.str) && !run.excluded)
    .sort((left, right) => left.fontSize - right.fontSize);
  const total = samples.reduce((sum, run) => sum + run.item.str.length, 0);
  let count = 0;
  for (const run of samples) {
    count += run.item.str.length;
    if (count >= total / 2) return run.fontSize;
  }
  return 12;
}

function noteContentIds(tree: StructTreeNode | null): Set<string> {
  const ids = new Set<string>();
  const visit = (node: StructTreeNode, excluded = false) => {
    excluded ||= /^(?:Note|Artifact|Header|Footer)$/i.test(node.role);
    for (const child of node.children) {
      if ("role" in child) visit(child, excluded);
      else if (excluded && child.type === "content") ids.add(child.id);
    }
  };
  if (tree) visit(tree);
  return ids;
}

function marginKey(page: PageText, line: Line): string | undefined {
  const relativeY = line.y / page.height;
  if ((relativeY > 0.16 && relativeY < 0.82) || line.fontSize > page.bodyFont * 1.08 || line.text.length > 180) return;
  const text = line.text.toLocaleLowerCase().replace(/\d+/g, "#");
  return `${relativeY < 0.5 ? "top" : "bottom"}:${Math.round(relativeY * 40)}:${text}`;
}

function typicalLineSpacing(page: PageText): number {
  const gaps = page.lines.flatMap((line, index) => {
    const previous = page.lines[index - 1];
    if (!previous || Math.abs(line.fontSize - previous.fontSize) > page.bodyFont * 0.08
      || Math.abs(line.runs[0].x - previous.runs[0].x) > page.bodyFont * 2) return [];
    const gap = line.y - previous.y;
    return gap >= page.bodyFont * 0.8 && gap <= page.bodyFont * 2.4 ? [gap] : [];
  }).sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] ?? page.bodyFont * 1.3;
}

export async function pdfTextFingerprint(parts: Iterable<string>): Promise<string> {
  const text = Array.from(parts).join("").replace(/\s+/g, "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

/** Keep original text-run indexes so native highlights can skip the same items. */
export async function extractPdfNarration(pdf: PDFDocumentProxy): Promise<{
  pages: { page: number; text: string; paragraphs: PdfParagraph[] }[];
  excludedItems: Record<string, number[]>;
  originalTextHash: string;
}> {
  const pages: PageText[] = [];
  const originalText: string[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const [content, tree] = await Promise.all([
      page.getTextContent({ includeMarkedContent: true }), page.getStructTree().catch(() => null),
    ]);
    const view = page.getViewport({ scale: 1 });
    const notes = noteContentIds(tree);
    const marked: boolean[] = [];
    const runs: Run[] = [];
    let index = 0;
    for (const item of content.items) {
      if (!("str" in item)) {
        if (item.type === "endMarkedContent") marked.pop();
        else marked.push(marked.at(-1) === true || notes.has(item.id)
          || ("tag" in item && item.tag === "Artifact"));
        continue;
      }
      originalText.push(item.str);
      const [x, y] = view.convertToViewportPoint(item.transform[4], item.transform[5]);
      runs.push({ item, index: index++, x, y,
        fontSize: Math.hypot(item.transform[2], item.transform[3]) || item.height,
        excluded: marked.at(-1) === true, kind: marked.at(-1) === true ? "note" : undefined });
    }
    const bodyFont = typicalFont(runs);
    for (const run of runs) {
      if (run.kind || run.fontSize >= bodyFont * 0.9 || !/^(?:\d{1,3}|\[\d{1,3}\]|[†‡*]+)$/.test(run.item.str.trim())) continue;
      const neighbor = runs.filter((other) => other.fontSize > run.fontSize * 1.1
        && other.x <= run.x && run.x - other.x - other.item.width < bodyFont * 2
        && Math.abs(other.y - run.y) < bodyFont * 0.8).sort((a, b) => Math.abs(a.y - run.y) - Math.abs(b.y - run.y))[0];
      if (neighbor) { run.y = neighbor.y; run.kind = "noteReference"; run.excluded = true; }
    }
    const rows = new Map<number, Run[]>();
    for (const run of runs) {
      // PDF.js often emits a literal space as a separate run. Dropping it
      // joins words when the glyph positions touch or the space has no width.
      if (!run.item.str) continue;
      const key = Math.round(run.y / 2);
      const adjacent = rows.get(key - 1) ?? rows.get(key + 1);
      const row = rows.get(key) ?? (adjacent && Math.abs(adjacent[0].y - run.y) < 1 ? adjacent : []);
      row.push(run);
      if (row.length === 1) rows.set(key, row);
    }
    const lines = Array.from(rows.values()).flatMap((row) => {
      row.sort((left, right) => left.x - right.x);
      const groups: Run[][] = [[]];
      for (const run of row) {
        const prior = groups.at(-1)!.at(-1);
        if (!run.item.str.trim() && !prior) continue;
        // Some producers draw the same glyphs twice to simulate bold.
        // Keep the first run's original index for native highlighting.
        if (prior && prior.item.str === run.item.str && Math.abs(prior.x - run.x) < 0.8
          && Math.abs(prior.y - run.y) < 0.8 && Math.abs(prior.item.width - run.item.width) < 0.8) continue;
        if (prior && prior.x + prior.item.width < view.width / 2 && run.x > view.width / 2
          && run.x - prior.x - prior.item.width > Math.max(16, prior.fontSize * 1.5)) groups.push([]);
        groups.at(-1)!.push(run);
      }
      return groups.filter((group) => group.length).map((group) => ({ runs: group, y: group[0].y, fontSize: typicalFont(group),
        text: normalizeReadingText(group.map((run) => run.item.str).join(" ")) }));
    }).sort((left, right) => left.y - right.y);
    const bodyRuns = runs.filter((run) => run.y / view.height > 0.12 && run.y / view.height < 0.8);
    pages.push({ page: number, height: view.height, runs, lines: orderedLines(lines, view.width), bodyFont: typicalFont(bodyRuns.length ? bodyRuns : runs) });
  }

  const repeated = new Map<string, Set<number>>();
  for (const page of pages) {
    for (const line of page.lines) {
      const key = marginKey(page, line);
      if (!key) continue;
      const occurrences = repeated.get(key) ?? new Set<number>();
      occurrences.add(page.page);
      repeated.set(key, occurrences);
    }
  }
  const pageLabel = /^(?:page\s*)?[-–—(\[]?\s*(?:\d{1,5}|[ivxlcdm]{1,8})(?:\s*(?:of|\/)\s*\d{1,5})?\s*[-–—)\]]?$/i;
  const excludedItems: Record<string, number[]> = {};
  const output: { page: number; text: string; paragraphs: PdfParagraph[] }[] = [];
  let endnotes = false;
  let endnoteFont = 0;
  for (const page of pages) {
    let footnoteStart = Infinity;
    let notesHeading = false;
    for (const [index, line] of page.lines.entries()) {
      const y = line.y / page.height;
      const key = marginKey(page, line);
      const repeatedMargin = !!key && (repeated.get(key)?.size ?? 0) >= Math.min(3, Math.max(2, pdf.numPages));
      // Small print above the footer is often a footnote, not page furniture.
      const smallMargin = (y < 0.12 || y > 0.94) && line.fontSize < page.bodyFont * 0.88;
      const pageNumber = (y < 0.16 || y > 0.78) && line.fontSize <= page.bodyFont * 1.08 && pageLabel.test(line.text);
      const extremeMargin = (y < 0.035 || y > 0.97) && line.fontSize <= page.bodyFont;
      if (repeatedMargin || smallMargin || pageNumber || extremeMargin) {
        line.runs.forEach((run) => { run.excluded = true; run.kind = "pageFurniture"; });
        continue;
      }
      const small = line.fontSize <= page.bodyFont * 0.92;
      const markedNote = /^(?:\[?\d{1,3}[\].)]?\s+|[†‡*]+\s*|footnotes?\b)/i.test(line.text);
      if (endnotes && endnoteFont && line.fontSize > endnoteFont * 1.12 && !markedNote && /\p{L}{3}/u.test(line.text)) endnotes = false;
      if (y > 0.5 && /^(?:footnotes?|notes?)\s*:?$/i.test(line.text)) {
        footnoteStart = line.y;
        notesHeading = true;
      } else if (y > 0.6 && small && markedNote) {
        footnoteStart = Math.min(footnoteStart, line.y);
      }
      if (y > 0.5 && /^1\s*[.)]\s/.test(line.text) && small
        && page.lines.slice(index + 1).some((next) => /^2\s*[.)]\s/.test(next.text))) { endnotes = true; endnoteFont = line.fontSize; }
      if (/^(?:endnotes|chapter\s+notes)\s*:?$/i.test(line.text)) { endnotes = true; endnoteFont = 0; }
      if (endnotes && !endnoteFont && markedNote) endnoteFont = line.fontSize;
      if (endnotes || line.y >= footnoteStart && (small || notesHeading)) line.runs.forEach((run) => { run.excluded = true; run.kind = "note"; });
    }
    for (const run of page.runs) {
      const value = run.item.str.trim();
      const y = run.y / page.height;
      const isolatedPageLabel = pageLabel.test(value) && page.lines.some((line) => line.runs.includes(run) && pageLabel.test(line.text));
      if (!run.kind && (y < 0.16 || y > 0.78) && run.fontSize <= page.bodyFont * 1.08
        && pageLabel.test(value) && (run.fontSize < page.bodyFont * 0.9 || isolatedPageLabel)) { run.excluded = true; run.kind = "pageFurniture"; }
      // Superscript footnote references should not interrupt the spoken body.
      if (!run.kind && run.fontSize < page.bodyFont * 0.9 && /^(?:\d{1,3}|\[\d{1,3}\]|[†‡*]+)$/.test(value)) { run.excluded = true; run.kind = "noteReference"; }
    }
    excludedItems[String(page.page)] = page.runs.filter((run) => run.excluded).map((run) => run.index);
    const groups: Line[][] = [];
    const leading = typicalLineSpacing(page);
    for (const line of page.lines) {
      const previous = groups.at(-1)?.at(-1);
      const kind = (value: Line) => value.runs.find((run) => run.kind !== "noteReference")?.kind;
      if (!previous || kind(previous) !== kind(line) || line.y <= previous.y
        || line.y - previous.y > leading * 1.7 || Math.abs(line.fontSize - previous.fontSize) > page.bodyFont * 0.08
        || /^\d+[.)]\s/.test(line.text) || /[.!?]$/.test(previous.text) && line.runs[0].x > previous.runs[0].x + page.bodyFont) groups.push([]);
      groups.at(-1)!.push(line);
    }
    const paragraphs = groups.map((group) => paragraphFromLines(group, page.bodyFont)).filter((paragraph) => paragraph.text);
    output.push({ page: page.page, text: paragraphs.map((paragraph) => paragraph.text).join("\n\n"), paragraphs });
  }
  // Some PDF producers merge superscript digits into an ordinary text run. Only
  // infer inline references when a matching numbered note exists in the document.
  const noteNumbers = new Set(output.flatMap((page) => page.paragraphs.flatMap((paragraph) => {
    const number = paragraph.readingSpans.some((span) => span.kind === "note")
      ? paragraph.text.match(/^(\d{1,3})[.)]?\s/)?.[1] : undefined;
    return number ? [number] : [];
  })));
  for (const page of output) for (const paragraph of page.paragraphs) {
    for (const match of paragraph.text.matchAll(/(?:[\p{L}\p{M}](?=\d)|[,.;!?…'"”’)\]]\s*)(\d{1,3})(?=\s|$|[.,;!?])/gu)) {
      if (!noteNumbers.has(match[1])) continue;
      const start = match.index + match[0].length - match[1].length;
      if (!paragraph.readingSpans.some((span) => start >= span.start && start < span.start + span.length)) {
        paragraph.readingSpans.push({ start, length: match[1].length, kind: "noteReference" });
      }
    }
  }
  return { pages: output, excludedItems, originalTextHash: await pdfTextFingerprint(originalText) };
}

function remapPdfExclusions(book: LibraryBook, parsed: ParsedBook): TextExclusion[] {
  const exclusions: TextExclusion[] = [];
  for (const exclusion of book.readingOptions?.exclusions ?? []) {
    const previous = book.blocks[exclusion.blockIndex];
    if (!previous) continue;
    const locations = (previous.pdfSourceSpans ?? []).flatMap((source) => {
      const start = Math.max(exclusion.start, source.start);
      const end = Math.min(exclusion.start + exclusion.length, source.start + source.length);
      return end > start ? [{ item: source.item, offset: source.offset + start - source.start, length: end - start }] : [];
    });
    for (const block of parsed.blocks) {
      if (block.page !== previous.page) continue;
      for (const source of block.pdfSourceSpans ?? []) for (const location of locations) {
        if (source.item !== location.item) continue;
        const start = Math.max(source.offset, location.offset);
        const end = Math.min(source.offset + source.length, location.offset + location.length);
        if (end > start) exclusions.push({ blockIndex: block.index, start: source.start + start - source.offset, length: end - start });
      }
      if (!locations.length) {
        const text = previous.text.slice(exclusion.start, exclusion.start + exclusion.length);
        const start = text ? block.text.indexOf(text) : -1;
        if (start >= 0) { exclusions.push({ blockIndex: block.index, start, length: text.length }); break; }
      }
    }
  }
  const merged: TextExclusion[] = [];
  for (const span of exclusions.sort((a, b) => a.blockIndex - b.blockIndex || a.start - b.start)) {
    const previous = merged.at(-1);
    if (previous?.blockIndex === span.blockIndex && previous.start + previous.length >= span.start) {
      previous.length = Math.max(previous.start + previous.length, span.start + span.length) - previous.start;
    } else merged.push({ ...span });
  }
  return merged.slice(0, 200);
}

/** Map a legacy cursor and text exclusions onto the regrouped original PDF items. */
export function refreshPdfNarration(book: LibraryBook, parsed: ParsedBook): LibraryBook {
  const previous = book.blocks[book.position.blockIndex];
  const page = pdfPageForBlock(book.blocks, book.position.blockIndex);
  const candidates = parsed.blocks.filter((block) => block.page === page);
  const normalize = (text: string) => text.replace(/\s+/g, "");
  const oldText = normalize(previous?.text ?? "");
  const location = previous?.pdfSourceSpans?.[0];
  const match = candidates.find((block) => location && block.pdfSourceSpans?.some((source) => source.item === location.item
    && location.offset >= source.offset && location.offset < source.offset + source.length))
    ?? candidates.find((block) => oldText && normalize(block.text).includes(oldText))
    ?? candidates.find((block) => {
      const text = normalize(block.text);
      return text.length > 20 && oldText.includes(text);
    })
    ?? candidates.find((block) => oldText.length > 40 && normalize(block.text).includes(oldText.slice(0, 40)))
    ?? candidates[0] ?? parsed.blocks.find((block) => (block.page ?? 1) > page) ?? parsed.blocks.at(-1)!;
  const now = new Date().toISOString();
  return { ...book, blocks: parsed.blocks, chapters: parsed.chapters,
    chunkingRevision: READING_CHUNK_REVISION,
    readingOptions: book.readingOptions ? { ...book.readingOptions, exclusions: remapPdfExclusions(book, parsed) } : undefined,
    pdfNarrationRevision: parsed.pdfNarrationRevision, pdfExcludedItems: parsed.pdfExcludedItems,
    pdfOriginalTextHash: parsed.pdfOriginalTextHash, updatedAt: now,
    position: { ...book.position, blockIndex: match.index,
      offsetSeconds: match.text === previous?.text ? book.position.offsetSeconds : 0, updatedAt: now } };
}
