import assert from "node:assert/strict";
import test from "node:test";
import { cleanReadingCopy, DEFAULT_READING_OPTIONS, nextReadingBlock, parsePronunciations, prepareReading, readingWordTimings, readingTextFingerprint, type Pronunciation } from "./readingOptions";
import { DEFAULT_READER_PREFERENCES, parseReaderPreferences } from "./readerPreferences";
import type { TextBlock } from "./types";

function blocks(...texts: string[]): TextBlock[] {
  return texts.map((text, index) => ({ text, index, chapterIndex: -1, isHeading: false, page: index + 1 }));
}
const rule = (word: string, replacement: string, language = "en"): Pronunciation => ({ id: word, word, replacement, language });

test("balanced nested delimiters cross chunk boundaries without swallowing unmatched text", () => {
  const source = blocks("Before (an aside [inside", "the aside]) after. Keep (an unfinished thought.");
  const passages = prepareReading({ blocks: source, readingOptions: { ...DEFAULT_READING_OPTIONS, skipParentheses: true } });
  assert.equal(passages[0].text, "Before");
  assert.equal(passages[1].text, "after. Keep (an unfinished thought.");
  assert.equal(source[0].text, "Before (an aside [inside");
  const restored = prepareReading({ blocks: source });
  assert.equal(restored[0].text, source[0].text);
});

test("citation-only filtering keeps explanations and editorial brackets", () => {
  const source = blocks("Jesus is the minister (Heb. 8:2), with a name (pronounced row). See also (Smith, 2020) and [humankind].");
  const result = prepareReading({ blocks: source, readingOptions: { ...DEFAULT_READING_OPTIONS, skipCitations: true } });
  assert.equal(result[0].text, "Jesus is the minister, with a name (pronounced row). See also and [humankind].");
});

test("notes, page furniture, headings, page exclusions and manual text ranges are reversible", () => {
  const source = blocks("Title", "Main prose.61", "61 A note.", "Copyright", "Other prose.");
  source[0].isHeading = true;
  source[1].readingSpans = [{ start: 11, length: 2, kind: "noteReference" }];
  source[2].readingSpans = [{ start: 0, length: source[2].text.length, kind: "note" }];
  source[3].readingSpans = [{ start: 0, length: source[3].text.length, kind: "pageFurniture" }];
  const options = { ...DEFAULT_READING_OPTIONS, readHeadings: false, skippedPages: [5], exclusions: [{ blockIndex: 1, start: 0, length: 5 }] };
  const result = prepareReading({ blocks: source, readingOptions: options });
  assert.deepEqual(result.map((passage) => passage.text), ["", "prose.", "", "", ""]);
  assert.equal(nextReadingBlock(result, 0), 1);
  assert.equal(nextReadingBlock(result, 2), undefined);
  assert.equal(nextReadingBlock(result, 4, -1), 1);
  const restored = prepareReading({ blocks: source, readingOptions: { ...DEFAULT_READING_OPTIONS, skipNotes: false, skipPageFurniture: false } });
  assert.deepEqual(restored.map((passage) => passage.text), source.map((block) => block.text));
});

test("pronunciations match whole Unicode words and literal longest phrases without cascading", () => {
  const source = blocks("Latin LATIN Latinist New York and York. C++ café cafés.");
  const rules = [rule("Latin", "la-teen"), rule("New York", "noo york"), rule("York", "york-shire"), rule("C++", "see plus plus"), rule("café", "ka-fay")];
  const result = prepareReading({ blocks: source }, rules);
  assert.equal(result[0].text, "la-teen la-teen Latinist noo york and york-shire. see plus plus ka-fay cafés.");
  assert.equal(prepareReading({ blocks: source }, rules, "fr")[0].text, source[0].text);
});

test("phrase overrides cross chunks and skipped text is never reintroduced", () => {
  const source = blocks("Visit New", "York, then (New York).");
  const result = prepareReading({ blocks: source, readingOptions: { ...DEFAULT_READING_OPTIONS, skipParentheses: true } }, [rule("New York", "noo york")]);
  assert.deepEqual(result.map((passage) => passage.text), ["Visit noo york", ", then."]);
});

test("word timings map expanded phonetic spellings and omissions back to the original word", () => {
  const source = blocks("Say (aside) Athanasius now.");
  const passage = prepareReading({ blocks: source, readingOptions: { ...DEFAULT_READING_OPTIONS, skipParentheses: true } }, [rule("Athanasius", "ath uh NAY see us")])[0];
  const cues = readingWordTimings(passage, false, "en", [[0, 0, 1], [1, 1, 2], [2, 2, 3], [3, 3, 4], [4, 4, 5], [5, 5, 6], [6, 6, 7]]);
  assert.equal(cues.length, 7);
  assert.deepEqual(cues.slice(1, 6).map((cue) => source[0].text.slice(cue.word.start, cue.word.start + cue.word.length)), Array(5).fill("Athanasius"));
  assert.equal(source[0].text.slice(cues.at(-1)!.word.start, cues.at(-1)!.word.start + cues.at(-1)!.word.length), "now");
});

test("saved account pronunciations validate, survive reload, and update prepared speech", () => {
  const source = blocks("Latin");
  const pronunciations = [rule("Latin", "la-teen")];
  const settings = parseReaderPreferences({ ...DEFAULT_READER_PREFERENCES, updatedAt: new Date().toISOString(), pronunciations });
  assert.deepEqual(settings?.pronunciations, pronunciations);
  assert.equal(prepareReading({ blocks: source }, settings!.pronunciations)[0].text, "la-teen");
  assert.equal(prepareReading({ blocks: source }, [rule("Latin", "LAT-in")])[0].text, "LAT-in");
  assert.equal(prepareReading({ blocks: source }, [])[0].text, "Latin");
  assert.equal(parsePronunciations([rule("Latin", "la-teen"), rule("LATIN", "duplicate"), rule("", "empty"), { ...rule("bad", "..."), id: 5 }]).length, 1);
});

test("speech fingerprints change with pronunciation/cleanup text and stay short for file cache paths", async () => {
  assert.notEqual(await readingTextFingerprint("Latin"), await readingTextFingerprint("la-teen"));
  assert.equal(await readingTextFingerprint("Latin"), await readingTextFingerprint("Latin"));
  assert.equal((await readingTextFingerprint("a".repeat(10_000))).length, 64);
});

test("canonical EDU copies retain clean block indexes and source highlights", () => {
  const source = blocks("Chapter", "Main text.61", "61 A note.", "Next paragraph");
  source[0].isHeading = true;
  source.forEach((block) => { block.chapterIndex = 0; });
  source[1].readingSpans = [{ start: 10, length: 2, kind: "noteReference" }];
  source[1].pdfSourceSpans = [{ start: 0, length: source[1].text.length, item: 4, offset: 0 }];
  source[2].readingSpans = [{ start: 0, length: source[2].text.length, kind: "note" }];
  const cleaned = cleanReadingCopy({ title: "Test", format: "pdf", chapters: [{ title: "Chapter", startBlockIndex: 0 }], blocks: source });
  assert.deepEqual(cleaned.blocks.map((block) => block.text), ["Chapter", "Main text.", "Next paragraph"]);
  assert.deepEqual(cleaned.blocks.map((block) => block.index), [0, 1, 2]);
  assert.deepEqual(cleaned.blocks[1].pdfSourceSpans, [{ start: 0, length: 10, item: 4, offset: 0 }]);
  assert.equal(source[1].text, "Main text.61");
});
