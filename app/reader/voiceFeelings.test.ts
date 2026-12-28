import assert from "node:assert/strict";
import test from "node:test";
import { freeMultilingualChoices, freeVoiceChoices, goldVoiceChoices } from "./voiceFeelings";
import { isLightVoice } from "./voices";

test("free English offers the ten light voices and free multilingual offers the Supertonic voices", () => {
  const free = freeVoiceChoices();
  assert.equal(free.length, 10);
  assert.equal(new Set(free.map((voice) => voice.id)).size, 10);
  assert.ok(free.every((voice) => voice.name.endsWith("(free)") && voice.feeling && isLightVoice(voice.id)));

  const multilingual = freeMultilingualChoices();
  assert.equal(multilingual.length, 10);
  assert.ok(multilingual.every((voice) => /^[MF][1-5]$/.test(voice.id) && voice.feeling));
});

test("only Kokoro and public Phonon choices are ranked and English excludes Supertonic", () => {
  const gold = goldVoiceChoices("en");
  assert.deepEqual(gold.slice(0, 5).map(({ name }) => name), ["Heart", "Bella", "Nicole", "Jessica", "Michael"]);
  assert.ok(gold.every((voice) => !/^[MF][1-5]$/.test(voice.id)));
  const ranked = goldVoiceChoices("en", [{ id: "NbpkqMVS3CJeq2j8", kind: "catalog", locale: "US", gender: "female",
    name: "Zoey", description: "", feeling: "Playful" }], ["M3", "lite_wren", "NbpkqMVS3CJeq2j8", "af_bella"]);
  assert.deepEqual(ranked.slice(0, 2).map(({ name }) => name), ["Zoey", "Bella"]);
  assert.deepEqual(goldVoiceChoices("en", [], []), gold);
  assert.ok(gold.every((voice) => voice.feeling && !voice.id.startsWith("lite_")));
  // Non-English Gold is Kokoro only: Supertonic voices are free there.
  assert.ok(goldVoiceChoices("ja").length > 0);
  assert.ok(goldVoiceChoices("ja").every((voice) => !/^[MF][1-5]$/.test(voice.id)));
  assert.ok(goldVoiceChoices("ja").every((voice) => !voice.id.startsWith("lite_")));
});
