import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { parseFile } from "./importers";
import { DEFAULT_READING_OPTIONS, prepareReading } from "./readingOptions";
import { normalizeForSpeech } from "./speechText";
import { readingWordTimings } from "./readingOptions";
import { spokenWords } from "./spokenWord";

// Optional private regression samples; source PDFs are not checked into the repository.
const directory = process.env.FREEREADER_PDF_SAMPLES;
for (const [name, pages] of [
  ["Andrew Purves - Jesus, the Apostle and High Priest of Our Confession.pdf", 24],
  ["A short medieval reader [Pages 34-38] [2026-11-19].pdf", 6],
] as const) {
  test(`academic PDF reading options: ${name}`, { skip: !directory, timeout: 60_000 }, async () => {
    const bytes = await readFile(join(directory!, name));
    const book = await parseFile(new File([bytes], name, { type: "application/pdf" }));
    const passages = prepareReading(book);
    assert.equal(Math.max(...book.blocks.map((block) => block.page ?? 0)), pages);
    const text = passages.map((passage) => passage.text).join(" ");
    assert.ok(text.length > 5_000);
    assert.ok(!text.includes("Created from utoronto"));
    assert.ok(!text.includes("UTP SMR Interior-F2.indb"));
    if (pages === 24) {
      assert.ok(!book.blocks.some((block, index) => (block.page ?? 0) >= 22 && passages[index].text));
      assert.ok(text.includes("The position for which I argue"));
      const position = book.blocks.find((block) => block.text.includes("The position for which I argue"));
      assert.ok(position);
      assert.ok(position.text.includes("humankind, and the human response"));
      assert.ok(position.text.includes("in perfect obedience"));
      const opening = book.blocks.find((block) => block.page === 5 && block.text.startsWith("complex matter"));
      assert.ok(opening?.text.includes("understood"), "A physical PDF line break must not end the spoken passage mid-sentence");
      assert.ok(opening?.text.includes("of sacrifice."), "Normal sentence packing must include text across all three printed lines");
      assert.ok(text.includes("As Apostle Christ bears witness for God"), "Block quotations must remain readable when notes are skipped");
      assert.ok(text.includes("unswerving obedience to the Father."));
      assert.ok(!text.includes("A Declaration What True Prayer Is"), "Actual endnotes must still be skipped");
      assert.ok(!text.includes("Purves, Andrew. Reconstructing Pastoral Theology"), "The citation footer must still be skipped");
      for (const [index, block] of book.blocks.entries()) {
        if (!block.text.includes("faithful in ministry (John") && !block.text.includes("The position for which I argue")) continue;
        const normalized = normalizeForSpeech(passages[index].text);
        const words = spokenWords(normalized).filter((word) => /[\p{L}\p{N}]/u.test(normalized.slice(word.start, word.start + word.length)));
        const timings = spokenWords(normalized).map((_, index) => [index, index, index + .8] as [number, number, number]);
        assert.equal(readingWordTimings(passages[index], false, "en", timings).length, words.length, `PDF word cues were lost for ${block.text}`);
      }
    } else {
      assert.ok(text.indexOf("the example of many others") < text.indexOf("the Devil"));
      assert.ok(!text.includes("The tonsure is a haircut"));
      assert.ok(!text.includes("son,63"));
      assert.ok(!/humbled.”\s*82/.test(text));
      const restored = prepareReading({ ...book, readingOptions: { ...DEFAULT_READING_OPTIONS, skipNotes: false } }).map((passage) => passage.text).join(" ");
      assert.ok(restored.includes("The tonsure is a haircut"));
    }
  });
}
