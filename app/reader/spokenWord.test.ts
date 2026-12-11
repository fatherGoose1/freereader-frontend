import assert from "node:assert/strict";
import test from "node:test";
import { normalizeForSpeech } from "./speechText";
import { matchWordTimings, parseWordTimings, spokenWords, wordAtTime } from "./spokenWord";

const purvesPassages = [
  "faithful in ministry (John 10:7–9). Christological specificity is required to take us beyond either pragmatic or ecclesial practice models of pastoral work, to clarify the nature of pastoral work.",
  "The position for which I argue is this: first, Jesus Christ is himself both God’s saving Word of address to humankind, the human response of hearing and receiving that Word and acting in perfectand obedience toward God (see John 5:17–47; 10:30;",
];

for (const passage of purvesPassages) {
  test(`Kokoro citation timings stay mapped: ${passage.slice(0, 35)}`, () => {
    const spoken = normalizeForSpeech(passage);
    const words = spokenWords(spoken);
    const cues = matchWordTimings(passage, spoken, words.map((_, index) => [index, index, index + .8]));
    assert.equal(cues.length, words.length, `Dropped word cues for: ${spoken}`);
    for (const reference of passage.includes("10:7") ? ["10:7", "9"] : ["5:17", "47", "10:30"]) {
      const cue = cues.find(({ word }) => passage.slice(word.start, word.start + word.length) === reference);
      assert.ok(cue, `No cue for reference ${reference}`);
    }
    assert.equal(cues.at(-1)!.word.start, passage.lastIndexOf(passage.includes("10:7") ? "work" : "10:30"));
  });
}

test("word positions preserve the original whitespace, punctuation and Unicode", () => {
  const text = "Hello,  世界!\nDon't stop.";
  assert.deepEqual(spokenWords(text).map(({ start, length }) => text.slice(start, start + length)),
    ["Hello,", "世界!", "Don't", "stop."]);
  const cues = matchWordTimings(text, "Hello, 世界! Don't stop.", [[0, .2, 1], [1, 1.2, 2], [2, 2.1, 3], [3, 3.1, 4]]);
  assert.deepEqual(wordAtTime(cues, .5), { start: 0, length: 5 });
  assert.equal(wordAtTime(cues, 3.4)?.start, text.indexOf("stop."));
  assert.equal(wordAtTime(cues, 1.1), undefined);
});

test("only validated model timings highlight words; unsupported or unmatched text has no word cue", () => {
  assert.deepEqual(parseWordTimings([[0, 0, 1], [1, 1, 2]]), [[0, 0, 1], [1, 1, 2]]);
  assert.equal(parseWordTimings([[0, 1, 0]]), undefined);
  assert.equal(parseWordTimings([[1, 0, 1], [1, 1, 2]]), undefined);
  assert.deepEqual(matchWordTimings("Chapter IV", "Chapter 4.", [[1, .5, 1.2]])[0].word, { start: 8, length: 2 });
  assert.deepEqual(matchWordTimings("one — two", "one, two", [[0, 0, 1]]),
    [{ word: { start: 0, length: 3 }, startSeconds: 0, endSeconds: 1 }]);
  assert.equal(wordAtTime([], 1), undefined);
});

test("curly quotations and an em dash keep every word aligned in the Duchess passage", () => {
  const passage = "“Ah, well! It means much the same thing,” said the Duchess, digging her sharp little chin into Alice’s shoulder as she added, “and the moral of that is—‘Take care of the sense, and the sounds will take care of themselves.’”";
  const spoken = normalizeForSpeech(passage);
  const words = spokenWords(spoken);
  const matches = matchWordTimings(passage, spoken, words.map((_, index) => [index, index * .2, (index + 1) * .2]));
  assert.equal(matches.length, words.length);
  assert.deepEqual(matches.map(({ word }) => passage.slice(word.start, word.start + word.length)).slice(16, 31),
    ["into", "Alice’s", "shoulder", "as", "she", "added", "and", "the", "moral", "of", "that", "is", "Take", "care", "of"]);
});

test("word timings stay mapped after an em dash joins two displayed words", () => {
  const text = "He was looking up into the sky all the time he was speaking, and this Alice thought decidedly uncivil. “But perhaps he can’t help it,” she said to herself; “his eyes are so very nearly at the top of his head. But at any rate he might answer questions.—How am I to get in?” she repeated, aloud.";
  const spoken = normalizeForSpeech(text);
  const words = spokenWords(spoken);
  const cues = matchWordTimings(text, spoken, words.map((_, index) => [index, index, index + .8]));
  assert.equal(cues.length, words.length);
  const how = cues.find(({ word }) => text.slice(word.start, word.start + word.length) === "How");
  assert.ok(how);
  assert.equal(how.word.start, text.indexOf("How"));
  assert.deepEqual(wordAtTime(cues, how.startSeconds + .2), how.word);
});

test("speech-token boundaries preserve citations, clock times, amounts and internal punctuation", () => {
  const text = "At 12:30, read John 3:16–18; pay $1,234.56. Keep author@example.org and one(two)three. Split first_second and 1/2.";
  const spoken = normalizeForSpeech(text);
  const words = spokenWords(spoken);
  const cues = matchWordTimings(text, spoken, words.map((_, index) => [index, index, index + .8]));
  assert.equal(cues.length, words.length);
  assert.deepEqual(cues.map(({ word }) => text.slice(word.start, word.start + word.length)),
    ["At", "12:30", "read", "John", "3:16", "18", "pay", "1,234.56", "Keep", "author@example.org", "and", "one(two)three", "Split", "first", "second", "and", "1", "2"]);
});

test("normalization preserves decomposed-accent source offsets and punctuation-only timing gaps", () => {
  const text = "Cafe\u0301 ... ‘John 10:7–9.’ Then speak.";
  const spoken = normalizeForSpeech(text);
  const words = spokenWords(spoken);
  const timings = words.flatMap((word, index) => /[\p{L}\p{N}]/u.test(spoken.slice(word.start, word.start + word.length))
    ? [[index, index, index + .8] as [number, number, number]] : []);
  const cues = matchWordTimings(text, spoken, timings);
  assert.equal(cues.length, timings.length);
  assert.deepEqual(cues.map(({ word }) => text.slice(word.start, word.start + word.length)), ["Cafe\u0301", "John", "10:7", "9", "Then", "speak"]);
  assert.equal(cues.at(-1)!.word.start, text.indexOf("speak"));
  assert.deepEqual(matchWordTimings("one two", "only.", [[0, 0, 1]]), []);
});
