"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { NarrationRouter } from "./narration";
import { DEFAULT_READING_OPTIONS, MAX_PRONUNCIATIONS, prepareReading, readingOptions,
  type Pronunciation, type ReadingOptions } from "./readingOptions";
import type { LibraryBook } from "./types";
import type { NarratorVoice } from "./voices";
import { SPEECH_LANGUAGES, type SpeechLanguage } from "../languages";
import readerStyles from "./reader.module.css";
import styles from "./readingSettings.module.css";

export function parseSkippedPages(value: string, maximum: number): number[] {
  if (!value.trim()) return [];
  const pages = new Set<number>();
  for (const part of value.split(",")) {
    const match = part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    const start = Number(match?.[1]), end = Number(match?.[2] ?? match?.[1]);
    if (!match || start < 1 || end < start || end > maximum) throw new Error(`Enter page numbers or ranges between 1 and ${maximum}, such as 1, 3–5.`);
    for (let page = start; page <= end; page++) pages.add(page);
  }
  return [...pages].sort((a, b) => a - b);
}

type Props = {
  book: LibraryBook;
  pronunciations: Pronunciation[];
  voice: NarratorVoice;
  language: SpeechLanguage;
  speed: number;
  enhanced: boolean;
  free: boolean;
  signedIn: boolean;
  onSave: (options: ReadingOptions) => Promise<void>;
  onPronunciations: (entries: Pronunciation[]) => void;
  onBeforePreview: () => void;
  onClose: () => void;
};
const choices = [
  ["skipPageFurniture", "Skip headers, footers & page numbers", "Repeated page labels, copyright lines, and download footers."],
  ["skipNotes", "Skip footnotes & endnotes", "Also skips detected superscript note references."],
  ["skipCitations", "Skip parenthetical citations", "References such as (Heb. 8:2) or (Smith, 2020). Keeps other explanations."],
  ["skipParentheses", "Skip everything in parentheses (…)", "Includes explanations, dates, and citations."],
  ["skipBrackets", "Skip everything in square brackets […]", "May include editorial words that are part of a sentence."],
  ["readHeadings", "Read titles & section headings", "Keep chapter and section announcements in playback."],
] as const;

export default function ReadingSettingsPopover(props: Props) {
  const { book, language } = props;
  const languageName = SPEECH_LANGUAGES.find(([code]) => code === language)![1];
  const [draft, setDraft] = useState(() => readingOptions(book));
  const [pages, setPages] = useState(draft.skippedPages.join(", "));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [word, setWord] = useState("");
  const [replacement, setReplacement] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState("");
  const router = useRef<NarrationRouter | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const epoch = useRef(0);
  const passageInput = useRef<HTMLTextAreaElement>(null);
  const current = book.blocks[book.position.blockIndex];
  const maximum = Math.max(1, ...book.blocks.map((block) => block.page ?? 1));
  const pageError = useMemo(() => { try { parseSkippedPages(pages, maximum); return ""; } catch (error) { return (error as Error).message; } }, [pages, maximum]);
  const effective = { ...draft, skippedPages: pageError ? draft.skippedPages : parseSkippedPages(pages, maximum) };
  const passages = prepareReading({ ...book, readingOptions: effective }, props.pronunciations, language);
  const examples = book.blocks.map((block, index) => ({ block, passage: passages[index] }))
    .filter(({ passage }) => passage.omitted > 0).slice(0, 4);
  const skipped = passages.filter((passage) => !passage.text).length;
  const entries = props.pronunciations.filter((entry) => entry.language === language);

  function stopPreview() {
    epoch.current++;
    router.current?.stop();
    audio.current?.pause(); audio.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    setPreview(null);
  }
  useEffect(() => () => {
    epoch.current++;
    router.current?.stop(); audio.current?.pause();
    if (url.current) URL.revokeObjectURL(url.current);
  }, []);

  async function listen(id: string, text: string) {
    if (preview === id) { stopPreview(); return; }
    stopPreview(); setPreviewError("");
    if (!props.signedIn) { setPreviewError("Sign in to preview a pronunciation in your selected voice."); return; }
    props.onBeforePreview();
    const request = epoch.current;
    setPreview(id);
    try {
      router.current ??= new NarrationRouter();
      const result = await router.current.synthesize(text, props.voice, 12, undefined, false, props.speed, language,
        () => epoch.current === request, "audiobook", undefined, props.enhanced, props.free);
      if (epoch.current !== request) return;
      url.current = URL.createObjectURL(result.blob);
      const player = new Audio(url.current); audio.current = player;
      player.onended = stopPreview;
      player.onerror = () => { stopPreview(); setPreviewError("The pronunciation preview could not be played. Try again."); };
      await player.play();
    } catch (error) {
      if (epoch.current !== request) return;
      stopPreview();
      setPreviewError(error instanceof Error && error.message === "daily_audio_limit_reached"
        ? "You’ve reached your daily audio limit. Try again when your allowance resets."
        : error instanceof Error ? error.message : "Preview unavailable. Try again.");
    }
  }
  function cancelEdit() { stopPreview(); setEditing(null); setWord(""); setReplacement(""); setPreviewError(""); }
  function savePronunciation() {
    const cleanWord = word.trim(), cleanReplacement = replacement.trim();
    if (!/[\p{L}\p{N}]/u.test(cleanWord) || !/[\p{L}\p{N}]/u.test(cleanReplacement)) { setPreviewError("Enter a word or phrase and a pronounceable spelling."); return; }
    if (entries.some((entry) => entry.id !== editing && entry.word.toLowerCase() === cleanWord.toLowerCase())) { setPreviewError("An override for this word or phrase already exists. Edit that entry instead."); return; }
    if (editing === "new" && props.pronunciations.length >= MAX_PRONUNCIATIONS) { setPreviewError(`You can save up to ${MAX_PRONUNCIATIONS} pronunciations.`); return; }
    const entry = { id: editing === "new" ? crypto.randomUUID() : editing!, word: cleanWord, replacement: cleanReplacement, language };
    props.onPronunciations([...props.pronunciations.filter((item) => item.id !== entry.id), entry]);
    cancelEdit();
  }
  function excludeSelection(all = false) {
    const input = passageInput.current;
    if (!input || !current) return;
    const start = all ? 0 : input.selectionStart, end = all ? current.text.length : input.selectionEnd;
    if (end <= start) { setError("Select words in the passage below, then choose Skip selected text."); return; }
    if (draft.exclusions.length >= 200) { setError("You can save up to 200 text exclusions per document."); return; }
    setDraft({ ...draft, exclusions: [...draft.exclusions, { blockIndex: current.index, start, length: end - start }] });
    setError("");
  }
  async function save() {
    if (pageError) { setError(pageError); return; }
    stopPreview(); setSaving(true); setError("");
    try { await props.onSave(effective); props.onClose(); }
    catch (error) { setError(error instanceof Error ? error.message : "Reading settings could not be saved."); }
    finally { setSaving(false); }
  }
  return <div className={readerStyles.settingsBackdrop} onMouseDown={(event) => { event.preventDefault(); if (!saving) props.onClose(); }}>
    <div className={`${readerStyles.voicePopover} ${readerStyles.fontPopover} ${styles.popover}`} role="dialog" aria-modal="true" aria-label="Reading Settings"
      onMouseDown={(event) => event.stopPropagation()}>
      <div className={readerStyles.settingsTitle}><strong>Reading Settings</strong>
        <button type="button" disabled={saving || !!pageError} onClick={() => void save()}>{saving ? "Saving…" : "Done"}</button></div>
      <small>Choose what you hear. Your original text stays intact.</small>
      <div className={styles.content}>
        <section aria-label="Pronunciations" className={styles.pronunciationSection}>
          <details onToggle={(event) => { if (!event.currentTarget.open) stopPreview(); }}>
            <summary className={styles.pronunciationSummary}><span>Pronunciations</span><small>{entries.length} custom pronunciation{entries.length === 1 ? "" : "s"}</small></summary>
            <div className={styles.pronunciationBody}>
              <div className={styles.sectionTitle}><p className={styles.hint}>Applies to every {languageName} document</p><button type="button" disabled={editing !== null || props.pronunciations.length >= MAX_PRONUNCIATIONS} onClick={() => setEditing("new")}>＋ Add</button></div>
              {editing && <div className={styles.editor}>
                <div className={styles.pronunciationFields}>
                  <label className={styles.field}>Word or phrase<input autoFocus maxLength={120} value={word} placeholder="e.g. Athanasius" onChange={(event) => { stopPreview(); setWord(event.target.value); }} /></label>
                  <label className={styles.field}>Say it like this<input maxLength={200} value={replacement} placeholder="e.g. ath-uh-NAY-see-us" onChange={(event) => { stopPreview(); setReplacement(event.target.value); }} /></label>
                </div>
                <p className={styles.hint}>Write it the way it sounds. Saved overrides apply immediately, including to passages you’ve heard before.</p>
                <div className={styles.actions}><button type="button" disabled={!replacement.trim()} onClick={() => void listen("editor", replacement.trim())}>{preview === "editor" ? "■ Stop" : "▶ Play"}</button><button type="button" onClick={savePronunciation}>Save pronunciation</button><button type="button" onClick={cancelEdit}>Cancel</button></div>
              </div>}
              {!entries.length && !editing && <p className={styles.empty}>No pronunciation overrides yet. Add a name, word, or phrase to hear it your way.</p>}
              <ul className={`${styles.list} ${styles.pronunciationList}`}>{entries.map((entry) => <li key={entry.id}>
                <span className={styles.pronunciationText}><strong>{entry.word}</strong><span aria-hidden="true">→</span><small>{entry.replacement}</small></span>
                <div className={styles.actions}><button type="button" aria-label={`Play pronunciation for ${entry.word}`} onClick={() => void listen(entry.id, entry.replacement)}>{preview === entry.id ? "Stop" : "Play"}</button>
                  <button type="button" disabled={!!editing} onClick={() => { stopPreview(); setEditing(entry.id); setWord(entry.word); setReplacement(entry.replacement); }}>Edit</button>
                  <button type="button" aria-label={`Delete pronunciation for ${entry.word}`} onClick={() => { stopPreview(); props.onPronunciations(props.pronunciations.filter((item) => item.id !== entry.id)); }}>Delete</button></div>
              </li>)}</ul>
              {previewError && <p className={styles.error} role="alert">{previewError}</p>}
            </div>
          </details>
        </section>
        <section aria-label="Document cleanup"><strong className={styles.sectionHeading}>For this document</strong>
          {choices.map(([key, title, description]) => <label key={key} className={`${readerStyles.settingsRow} ${readerStyles.wordHighlightSetting} ${styles.option}`}>
            <span><span>{title}</span><small>{description}</small></span>
            <input type="checkbox" role="switch" checked={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.checked })} />
          </label>)}
          {book.format === "pdf" && <p className={styles.hint}>Notes and page furniture are detected from PDF layout. Review the preview and adjust these options for this document.</p>}
          {book.format === "pdf" && <label className={styles.field}>Skip PDF pages<input value={pages} onChange={(event) => setPages(event.target.value)} placeholder="e.g. 1, 21–24" aria-invalid={!!pageError} /><small>PDF file page numbers, including cover pages (1–{maximum}).</small></label>}
          <details><summary>Skip selected text or the current passage</summary>
            <label className={styles.field}>Current passage<textarea ref={passageInput} readOnly value={current?.text ?? ""} rows={4} /></label>
            <div className={styles.actions}><button type="button" onClick={() => excludeSelection()}>Skip selected text</button><button type="button" onClick={() => excludeSelection(true)}>Skip passage</button></div>
          </details>
          {draft.exclusions.length > 0 && <ul className={styles.list}>{draft.exclusions.map((span, index) => <li key={index}>
            <span>{book.blocks[span.blockIndex]?.text.slice(span.start, span.start + span.length)}</span>
            <button type="button" aria-label={`Restore skipped text ${index + 1}`} onClick={() => setDraft({ ...draft, exclusions: draft.exclusions.filter((_, n) => n !== index) })}>Restore</button>
          </li>)}</ul>}
          <details className={styles.preview}><summary>Preview cleanup · {skipped} passages skipped</summary>
            {examples.length ? examples.map(({ block, passage }) => <div key={block.index}><small>{block.page ? `PDF page ${block.page}` : `Passage ${block.index + 1}`}</small><p className={styles.original}>{block.text}</p><p><strong>Read aloud: </strong>{passage.text || "Skipped"}</p></div>)
              : <p>No text is skipped by these options.</p>}
          </details>
        </section>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.footer}>
        <button type="button" disabled={saving} onClick={() => { setDraft({ ...DEFAULT_READING_OPTIONS }); setPages(""); }}>Reset cleanup</button>
        <button type="button" disabled={saving} onClick={props.onClose}>Cancel</button>
      </div>
    </div>
  </div>;
}
