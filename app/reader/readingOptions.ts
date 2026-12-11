import type { LibraryBook, ParsedBook, TextBlock } from "./types";
import { matchWordTimings, type TimedSpokenWord, type WordTiming } from "./spokenWord";
import { normalizeForSpeech } from "./speechText";

export type ReadingKind = "pageFurniture" | "note" | "noteReference";
export type ReadingSpan = { start: number; length: number; kind: ReadingKind };
export type PdfSourceSpan = { start: number; length: number; item: number; offset: number };
export type TextExclusion = { blockIndex: number; start: number; length: number };
export type ReadingOptions = {
  skipPageFurniture: boolean;
  skipNotes: boolean;
  skipCitations: boolean;
  skipParentheses: boolean;
  skipBrackets: boolean;
  readHeadings: boolean;
  skippedPages: number[];
  exclusions: TextExclusion[];
};
export type Pronunciation = { id: string; word: string; replacement: string; language: string };
export const DEFAULT_READING_OPTIONS: ReadingOptions = {
  skipPageFurniture: true, skipNotes: true, skipCitations: false, skipParentheses: false,
  skipBrackets: false, readHeadings: true, skippedPages: [], exclusions: [],
};
export const MAX_PRONUNCIATIONS = 100;

export function parsePronunciations(value: unknown): Pronunciation[] {
  if (!Array.isArray(value)) return [];
  const result: Pronunciation[] = [];
  for (const entry of value.slice(0, MAX_PRONUNCIATIONS)) {
    if (!entry || typeof entry !== "object") continue;
    const { id, word, replacement, language } = entry;
    if ([id, word, replacement, language].some((part) => typeof part !== "string" || !part.trim())) continue;
    if (id.length > 80 || word.length > 120 || replacement.length > 200 || language.length > 16) continue;
    if (!/[\p{L}\p{N}]/u.test(word) || !/[\p{L}\p{N}]/u.test(replacement)) continue;
    if (result.some((item) => item.id === id || item.language === language && item.word.toLowerCase() === word.trim().toLowerCase())) continue;
    result.push({ id, word: word.trim(), replacement: replacement.trim(), language });
  }
  return result;
}

export function readingOptions(book: Pick<LibraryBook, "readingOptions">): ReadingOptions {
  return { ...DEFAULT_READING_OPTIONS, ...book.readingOptions };
}

type Point = { start: number; length: number };
export type ReadingPassage = { text: string; points: Point[]; omitted: number };
const cache = new WeakMap<TextBlock[], { signature: string; passages: ReadingPassage[] }>();
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Build speech separately from display text. Balanced delimiters and phrases can cross chunks. */
export function prepareReading(book: Pick<LibraryBook, "blocks" | "readingOptions">, pronunciations: Pronunciation[] = [], language = "en"): ReadingPassage[] {
  const options = readingOptions(book);
  const rules = pronunciations.filter((entry) => entry.language === language).sort((a, b) => b.word.length - a.word.length);
  const signature = JSON.stringify([options, rules]);
  const cached = cache.get(book.blocks);
  if (cached?.signature === signature) return cached.passages;
  let text = "";
  const starts: number[] = [];
  for (const block of book.blocks) { starts.push(text.length); text += `${block.text}\n`; }
  const omitted = new Uint8Array(text.length);
  const omit = (start: number, end: number) => omitted.fill(1, start, end);
  for (const [index, block] of book.blocks.entries()) {
    const start = starts[index];
    if (!options.readHeadings && block.isHeading || block.page && options.skippedPages.includes(block.page)) omit(start, start + block.text.length);
    for (const span of block.readingSpans ?? []) {
      if (span.kind === "pageFurniture" ? options.skipPageFurniture : options.skipNotes) omit(start + span.start, start + span.start + span.length);
    }
    for (const span of options.exclusions) if (span.blockIndex === index) omit(start + span.start, start + span.start + span.length);
  }
  const stack: { char: string; start: number }[] = [];
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === "(" || char === "[") stack.push({ char, start: index });
    else if ((char === ")" || char === "]") && stack.at(-1)?.char === (char === ")" ? "(" : "[")) {
      const open = stack.pop()!;
      const content = text.slice(open.start + 1, index).replace(/\s+/g, " ");
      // Require a recognizable reference form; explanations containing numbers are not enough.
      const citation = /^(?:(?:see|cf\.|e\.g\.)\s+)?(?:[1-3]\s+)?[\p{L}][\p{L}\s.,&’'-]{0,65}\s+\d{1,4}(?::\d|\s*[,;]\s*(?:p{1,2}\.\s*)?\d|[–-]\d|$)/iu.test(content)
        || /\b\p{L}+[\p{L}\s,&’-]*,\s*(?:18|19|20)\d{2}[a-z]?\b/iu.test(content);
      if (open.char === "(" && (options.skipParentheses || options.skipCitations && citation)
        || open.char === "[" && options.skipBrackets) omit(open.start, index + 1);
    }
  }
  const passages: ReadingPassage[] = book.blocks.map(() => ({ text: "", points: [], omitted: 0 }));
  const replacements = new Map<number, { end: number; text: string }>();
  if (rules.length) {
    const pattern = new RegExp(`(?:${rules.map((rule) => escape(rule.word).replace(/\s+/g, "\\s+")).join("|")})(?![\\p{L}\\p{N}\\p{M}_])`, "giu");
    for (const match of text.matchAll(pattern)) {
      const start = match.index, end = start + match[0].length;
      if (/[\p{L}\p{N}\p{M}_]$/u.test(text.slice(Math.max(0, start - 2), start))) continue;
      if (omitted.subarray(start, end).some(Boolean)) continue;
      const rule = rules.find((rule) => rule.word.toLowerCase().replace(/\s+/g, " ") === match[0].toLowerCase().replace(/\s+/g, " "))!;
      replacements.set(start, { end, text: rule.replacement });
    }
  }
  let blockIndex = 0;
  for (let index = 0; index < text.length;) {
    while (blockIndex + 1 < starts.length && starts[blockIndex + 1] <= index) blockIndex++;
    const block = book.blocks[blockIndex];
    const passage = passages[blockIndex];
    const local = index - starts[blockIndex];
    if (local >= block.text.length) { index++; continue; }
    if (omitted[index]) {
      passage.omitted++;
      // Avoid joining words on either side of an inline exclusion.
      passage.text += " "; passage.points.push({ start: local, length: 0 }); index++; continue;
    }
    const replacement = replacements.get(index);
    if (replacement) {
      passage.text += replacement.text;
      for (let n = 0; n < replacement.text.length; n++) passage.points.push({ start: local, length: Math.min(replacement.end - index, block.text.length - local) });
      index = replacement.end;
    } else { passage.text += text[index]; passage.points.push({ start: local, length: 1 }); index++; }
  }
  for (const passage of passages) {
    // Collapse whitespace while retaining original offsets for highlighting.
    const chars: string[] = [], points: Point[] = [];
    for (let index = 0; index < passage.text.length; index++) {
      const char = /\s/.test(passage.text[index]) ? " " : passage.text[index];
      if (char === " " && (!chars.length || chars.at(-1) === " ")) continue;
      if (/[,.;:!?]/.test(char) && chars.at(-1) === " ") { chars.pop(); points.pop(); }
      chars.push(char); points.push(passage.points[index]);
    }
    if (chars.at(-1) === " ") { chars.pop(); points.pop(); }
    passage.text = chars.join(""); passage.points = points;
    if (!/[\p{L}\p{N}]/u.test(passage.text)) { passage.text = ""; passage.points = []; }
  }
  cache.set(book.blocks, { signature, passages });
  return passages;
}

export function readingWordTimings(passage: ReadingPassage, heading: boolean, language: string, timings?: WordTiming[]): TimedSpokenWord[] {
  return matchWordTimings(passage.text, normalizeForSpeech(passage.text, heading, language), timings).flatMap((cue) => {
    const points = passage.points.slice(cue.word.start, cue.word.start + cue.word.length).filter((point) => point.length);
    if (!points.length) return [];
    const start = Math.min(...points.map((point) => point.start));
    const end = Math.max(...points.map((point) => point.start + point.length));
    return [{ ...cue, word: { start, length: end - start } }];
  });
}

export function nextReadingBlock(passages: ReadingPassage[], start: number, direction = 1): number | undefined {
  for (let index = start; index >= 0 && index < passages.length; index += direction) if (passages[index].text) return index;
}

const fingerprints = new Map<string, Promise<string>>();
export function readingTextFingerprint(text: string): Promise<string> {
  let value = fingerprints.get(text);
  if (!value) {
    value = crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
      .then((bytes) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join(""));
    fingerprints.set(text, value);
    if (fingerprints.size > 256) fingerprints.delete(fingerprints.keys().next().value!);
  }
  return value;
}

/** EDU stores canonical speech by block index; keep its default clean reading copy. */
export function cleanReadingCopy(book: ParsedBook): ParsedBook {
  const passages = prepareReading(book);
  const blocks: TextBlock[] = book.blocks.flatMap((block, index) => {
    const passage = passages[index];
    if (!passage.text) return [];
    const pdfSourceSpans: PdfSourceSpan[] = [];
    for (const [start, point] of passage.points.entries()) {
      if (!point.length) continue;
      const source = block.pdfSourceSpans?.find((span) => point.start >= span.start && point.start < span.start + span.length);
      if (!source) continue;
      const offset = source.offset + point.start - source.start;
      const last = pdfSourceSpans.at(-1);
      if (last?.item === source.item && last.start + last.length === start && last.offset + last.length === offset) last.length++;
      else pdfSourceSpans.push({ start, length: 1, item: source.item, offset });
    }
    return [{ ...block, text: passage.text, readingSpans: undefined,
      pdfSourceSpans: block.pdfSourceSpans ? pdfSourceSpans : undefined }];
  }).map((block, index) => ({ ...block, index }));
  const chapterIndexes = new Map<number, number>();
  const chapters = book.chapters.flatMap((chapter, index) => {
    const first = blocks.find((block) => block.chapterIndex === index);
    if (!first) return [];
    chapterIndexes.set(index, chapterIndexes.size);
    return [{ ...chapter, startBlockIndex: first.index }];
  });
  return { ...book, chapters, blocks: blocks.map((block) => ({ ...block, chapterIndex: chapterIndexes.get(block.chapterIndex) ?? -1 })) };
}
