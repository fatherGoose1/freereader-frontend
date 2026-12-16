import assert from "node:assert/strict";
import test from "node:test";
import type { PDFDocumentProxy, TextItem } from "pdfjs-dist/types/src/display/api";
import { extractPdfNarration, PDF_NARRATION_REVISION, refreshPdfNarration } from "./pdfNarration";
import { DEFAULT_READING_OPTIONS } from "./readingOptions";
import type { LibraryBook, ParsedBook, TextBlock } from "./types";

function item(str: string, x: number, y: number, size = 12, width = str.length * size / 2): TextItem {
  return { str, transform: [size, 0, 0, size, x, 800 - y], width, height: size, dir: "ltr", fontName: "test", hasEOL: true };
}
function pdf(pages: TextItem[][]): PDFDocumentProxy {
  return { numPages: pages.length, getPage: async (number: number) => ({
    getTextContent: async () => ({ items: pages[number - 1] }), getStructTree: async () => null,
    getViewport: () => ({ width: 600, height: 800, convertToViewportPoint: (x: number, y: number) => [x, 800 - y] }),
  }) } as unknown as PDFDocumentProxy;
}

test("PDF words separated by zero-width spaces survive baseline jitter and duplicate overprinting", async () => {
  const result = await extractPdfNarration(pdf([[
    item("Course", 40, 120.9), item("Course", 40.25, 121.1), item(" ", 76, 121, 12, 0),
    item("notes", 76, 121.1), item(" ", 50, 200),
  ]]));
  assert.equal(result.pages[0].text, "Course notes");
  assert.equal(result.pages[0].paragraphs[0].pdfSourceSpans.at(-1)?.item, 3);
});

test("column paragraphs stay in reading order and retain original PDF item locations", async () => {
  const runs = Array.from({ length: 8 }, (_, n) => [item(`Left ${n} continues`, 50, 120 + n * 16, 12, 180), item(`Right ${n} continues`, 330, 120 + n * 16, 12, 180)]).flat();
  const result = await extractPdfNarration(pdf([runs]));
  const text = result.pages[0].text;
  assert.ok(text.indexOf("Left 7") < text.indexOf("Right 0"));
  assert.ok(result.pages[0].paragraphs.flatMap((paragraph) => paragraph.pdfSourceSpans).some((span) => span.item === 1));
});

test("page furniture, notes and note references remain recoverable rather than deleted", async () => {
  const result = await extractPdfNarration(pdf([[item("Copyright", 50, 20, 9), item("Body text", 50, 160),
    item("61", 105, 157, 7), item("61 A footnote", 50, 650, 9), item("continued note", 50, 664, 9)]]));
  const spans = result.pages[0].paragraphs.flatMap((paragraph) => paragraph.readingSpans);
  assert.ok(spans.some((span) => span.kind === "pageFurniture"));
  assert.ok(spans.some((span) => span.kind === "note"));
  assert.ok(spans.some((span) => span.kind === "noteReference"));
  assert.match(result.pages[0].text, /Copyright/);
  assert.match(result.pages[0].text, /footnote/);
});

test("endnote sections carry across pages while ordinary numbered body lists remain body", async () => {
  const result = await extractPdfNarration(pdf([
    [item("The main body of the chapter ends here before the numbered endnote section begins.", 50, 350), item("1. First note", 50, 570, 9), item("2. Second note", 50, 600, 9)],
    [item("3. Third note", 50, 140, 9), item("4. Fourth note", 50, 160, 9)],
    [item("Next chapter", 50, 140, 16), item("The main text resumes here.", 50, 180, 12)],
  ]));
  assert.ok(result.pages[1].paragraphs.every((paragraph) => paragraph.readingSpans.some((span) => span.kind === "note")));
  assert.ok(result.pages[2].paragraphs.every((paragraph) => !paragraph.readingSpans.some((span) => span.kind === "note")));
  const list = await extractPdfNarration(pdf([[item("1. First body point", 50, 300), item("2. Second body point", 50, 320)]]));
  assert.ok(list.pages[0].paragraphs.every((paragraph) => !paragraph.readingSpans.length));
});

test("superscript-inflated line gaps do not break a body paragraph into individual printed lines", async () => {
  const result = await extractPdfNarration(pdf([[
    item("A complex matter is only partially", 50, 68.3),
    item("understood. The explanation continues", 50, 89.5), item("6", 112, 83.7, 9.975),
    item("on the next line without a new paragraph", 50, 115.2),
    item("and ends here.", 50, 135.4),
    item("A separate paragraph starts here.", 70, 185.4),
  ]]));
  const paragraphs = result.pages[0].paragraphs;
  assert.equal(paragraphs.length, 2);
  assert.match(paragraphs[0].text, /^A complex matter is only partially understood/);
  assert.match(paragraphs[0].text, /and ends here\.$/);
  assert.ok(paragraphs[0].readingSpans.some((span) => span.kind === "noteReference"));
  assert.ok(!paragraphs[0].readingSpans.some((span) => span.kind === "pageFurniture"));
});

test("small indented block quotations after a gap remain body text above genuine footnotes and a footer", async () => {
  const result = await extractPdfNarration(pdf([[
    ...Array.from({ length: 6 }, (_, index) => item("The main argument continues here in the ordinary body font.", 50, 420 + index * 16)),
    item("According to T. F. Torrance,", 50, 610),
    item("As Apostle Christ bears witness for God, that He is holy.", 68, 640, 10.8),
    item("As High Priest He acknowledges that witness and says Amen to it.", 68, 654.2, 10.8),
    item("61 A genuine footnote starts with its numbered marker.", 50, 704, 9),
    item("The footnote continues here.", 50, 718, 9),
    item("Purves, Andrew. Reconstructing Pastoral Theology.", 50, 784, 6),
  ]]));
  const quote = result.pages[0].paragraphs.find((paragraph) => paragraph.text.startsWith("As Apostle"));
  assert.ok(quote);
  assert.match(quote.text, /says Amen to it\.$/);
  assert.ok(!quote.readingSpans.some((span) => span.kind === "note"));
  const footnote = result.pages[0].paragraphs.find((paragraph) => paragraph.text.startsWith("61"));
  assert.ok(footnote?.readingSpans.some((span) => span.kind === "note"));
  const footer = result.pages[0].paragraphs.find((paragraph) => paragraph.text.startsWith("Purves"));
  assert.ok(footer?.readingSpans.some((span) => span.kind === "pageFurniture"));
});

test("refreshing regrouped PDFs preserves the source location and manually skipped text", () => {
  const block = (index: number, text: string, pdfSourceSpans: TextBlock["pdfSourceSpans"]): TextBlock => ({ index, text, page: 5, chapterIndex: -1, isHeading: false, pdfSourceSpans });
  const old: LibraryBook = { id: "test", title: "Test", format: "pdf", sourceName: "test.pdf", size: 1,
    createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", pdfNarrationRevision: 2, chapters: [],
    position: { blockIndex: 1, offsetSeconds: 4, speed: 1 },
    readingOptions: { ...DEFAULT_READING_OPTIONS, exclusions: [{ blockIndex: 1, start: 0, length: 10 }], skippedPages: [2] },
    blocks: [block(0, "complex matter", [{ start: 0, length: 14, item: 4, offset: 0 }]),
      block(1, "understood.", [{ start: 0, length: 6, item: 5, offset: 0 }, { start: 6, length: 5, item: 6, offset: 0 }])] };
  const parsed: ParsedBook = { title: "Test", format: "pdf", chapters: [], pdfNarrationRevision: PDF_NARRATION_REVISION,
    blocks: [block(0, "Header", []), block(1, "Earlier body text.", []), block(2, "complex matter understood.", [
      { start: 0, length: 14, item: 4, offset: 0 }, { start: 15, length: 6, item: 5, offset: 0 }, { start: 21, length: 5, item: 6, offset: 0 }])] };
  const refreshed = refreshPdfNarration(old, parsed);
  assert.equal(refreshed.position.blockIndex, 2);
  assert.equal(refreshed.position.offsetSeconds, 0);
  assert.deepEqual(refreshed.readingOptions?.exclusions, [{ blockIndex: 2, start: 15, length: 10 }]);
  assert.deepEqual(refreshed.readingOptions?.skippedPages, [2]);
  assert.deepEqual(old.readingOptions?.exclusions, [{ blockIndex: 1, start: 0, length: 10 }]);
});
