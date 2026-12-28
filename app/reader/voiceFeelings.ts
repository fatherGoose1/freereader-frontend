import { catalogVoiceRef, kokoroVoicesForLanguage, LIGHT_VOICES, supertonicVoices, type NarratorVoice } from "./voices";
import type { SpeechLanguage } from "./speech";
import type { PhononCatalogVoice, VoiceGender } from "./phonon";

const FEELINGS: Record<string, string> = {
  af_heart: "Warm", lite_wren: "Natural", lite_everly: "Gentle", lite_hadley: "Calm",
  lite_bryony: "Rich", lite_maeve: "Bright", lite_miles: "Resonant", lite_trevor: "Lively",
  lite_edwin: "Crisp", lite_hugh: "Tender",
  af_alloy: "Steady", af_aoede: "Melodic", af_bella: "Expressive", af_jessica: "Friendly",
  af_kore: "Composed", af_nicole: "Soft", af_nova: "Bright", af_river: "Gentle",
  af_sarah: "Clear", af_sky: "Airy", am_adam: "Grounded", am_echo: "Resonant",
  am_eric: "Confident", am_fenrir: "Bold", am_liam: "Warm", am_michael: "Calm",
  am_onyx: "Deep", am_puck: "Playful", am_santa: "Jolly", bf_alice: "Poised",
  bf_emma: "Soft", bf_isabella: "Elegant", bf_lily: "Cheerful", bm_daniel: "Measured",
  bm_fable: "Storytelling", bm_george: "Rich", bm_lewis: "Thoughtful",
  M1: "Direct", M2: "Easygoing", M3: "Grounded", M4: "Relaxed", M5: "Warm",
  F1: "Bright", F2: "Gentle", F3: "Lively", F4: "Expressive", F5: "Soothing",
  ef_dora: "Warm", em_alex: "Steady", em_santa: "Jolly", ff_siwis: "Gentle",
  hf_alpha: "Bright", hf_beta: "Soothing", hm_omega: "Deep", hm_psi: "Dramatic",
  if_sara: "Lyrical", im_nicola: "Measured", jf_alpha: "Warm", jf_gongitsune: "Storytelling",
  jf_nezumi: "Light", jf_tebukuro: "Soft", jm_kumo: "Calm", pf_dora: "Clear",
  pm_alex: "Friendly", pm_santa: "Jolly", zf_xiaobei: "Gentle", zf_xiaoni: "Playful",
  zf_xiaoxiao: "Bright", zf_xiaoyi: "Soft", zm_yunjian: "Bold", zm_yunxi: "Grounded",
  zm_yunxia: "Resonant", zm_yunyang: "Confident",
};

export type ChoiceGender = VoiceGender | "neutral";
export type VoiceChoice = { id: NarratorVoice; name: string; feeling: string; gender: ChoiceGender; accent?: string };

const LIGHT_GENDER: Record<string, VoiceGender> = {
  af_heart: "female", lite_wren: "female", lite_everly: "female", lite_hadley: "female",
  lite_bryony: "female", lite_maeve: "female", lite_miles: "male", lite_trevor: "male",
  lite_edwin: "male", lite_hugh: "male",
};

// Kokoro and Supertonic voice IDs encode gender: af/bf/ef/ff/hf/if/jf/pf/zf and
// F1-F5 are female; am/bm/em/hm/im/jm/pm/zm and M1-M5 are male.
function builtinGender(id: string): VoiceGender {
  if (/^[MF][1-5]$/.test(id)) return id[0] === "F" ? "female" : "male";
  return id[1] === "f" ? "female" : "male";
}

export function freeVoiceChoices(): VoiceChoice[] {
  return LIGHT_VOICES.map(([id, name]) => ({ id, name, feeling: FEELINGS[id], gender: LIGHT_GENDER[id] ?? "female" }));
}

// Free multilingual narration is the Supertonic voices for the selected language.
export function freeMultilingualChoices(): VoiceChoice[] {
  return supertonicVoices().map(([id, name]) => ({ id, name, feeling: FEELINGS[id] ?? "Clear", gender: builtinGender(id) }));
}

// Two months ending Dec 20, 2026. Older servers and offline clients use this snapshot.
const measuredOrder = `
  af_heart af_bella af_nicole af_jessica 8e7e52e7-77f4-4677-a488-ded347498b1a am_michael am_adam af_alloy af_kore am_fenrir
  am_onyx bm_george am_puck bm_daniel af_aoede af_sky af_sarah am_echo am_liam bf_emma ff_siwis bm_lewis
  lX3LavMNdlIbgEHH af_river bf_lily af_nova am_eric am_santa NbpkqMVS3CJeq2j8 bf_isabella bm_fable
  xPDpsV3F592srkjA xO8xQo3BrB8FuI6J 4SZHfMpw-p46Ywgs _6Aslh2DxfmnRLmP em_alex NIWIOv5vTi5eRMj8
  gfP44RlHwr2kEwk7 QXNr0SvkukLB4wPq cXoIXJ2llS8S0WOW nOykTmcH9ydsGGIc NIWoEurJHMJjyUTe GXaSqMEmOg12OIYb
  bf_alice bXwrkHhURL1VFJdG dGyGDKo2osj7h3s7 pf_dora if_sara
`.trim().split(/\s+/);

export function goldVoiceChoices(language: SpeechLanguage, catalog: PhononCatalogVoice[] = [], popularity?: string[]): VoiceChoice[] {
  const choices: VoiceChoice[] = kokoroVoicesForLanguage(language).map(([id, name]) => ({
    id, name, feeling: FEELINGS[id] ?? "Clear", gender: builtinGender(id),
    accent: id.startsWith("b") ? "British" : id.startsWith("a") ? "American" : undefined,
  }));
  if (language === "en") for (const voice of catalog) {
    choices.push({ id: catalogVoiceRef(voice.id), name: voice.name, feeling: voice.feeling, gender: voice.gender,
      accent: voice.locale === "UK" ? "British" : voice.locale === "US" ? "American" : undefined });
  }
  const order = popularity?.length ? popularity : measuredOrder;
  const ranks = new Map(order.map((id, index) => [id, index]));
  const rank = (id: string) => ranks.get(id.replace(/^catalog:/, "")) ?? order.length;
  return choices.sort((a, b) => rank(a.id) - rank(b.id));
}
