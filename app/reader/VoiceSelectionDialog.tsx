"use client";

import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { currentSessionAccessToken } from "./authToken";
import { speakPhononCatalog, speakPhononVoice, type PhononCatalog, type PhononCatalogVoice } from "./phonon";
import { telemetryContext } from "./telemetry";
import { testHeaders } from "../../lib/analytics-environment";
import { freeMultilingualChoices, freeVoiceChoices, goldVoiceChoices, type VoiceChoice } from "./voiceFeelings";
import { catalogVoiceRef, isCatalogVoice, phononVoiceRef, voicePreviewPath, type NarratorVoice } from "./voices";
import { SUPERTONIC_SPEECH_LANGUAGES, type SpeechLanguage } from "./speech";
import ReaderIcon from "./ReaderIcon";
import styles from "./reader.module.css";

type Props = {
  language: SpeechLanguage;
  selected: NarratorVoice;
  gold: boolean;
  suspended: boolean;
  session: Session | null;
  clones: PhononCatalog | null;
  catalog: PhononCatalogVoice[] | null;
  popularity?: string[];
  catalogError: boolean;
  onSelect: (voice: NarratorVoice) => void;
  onClone: () => void;
  onUpgrade: () => void;
  onClose: () => void;
};

const SAMPLE = "The story begins here, on a bright and quiet morning.";
type Kind = "free" | "builtin" | "catalog" | "clone";
const keyFor = (id: string, kind: Kind) => kind === "free" ? `free:${id}` : id;
const favoriteKey = "freereader.favoriteVoiceIDs.v1";

function VoiceCrown() {
  return <span className={styles.goldCrown}><ReaderIcon name="crown" /></span>;
}

function loadFavorites(): Set<string> {
  try {
    const ids = JSON.parse(localStorage.getItem(favoriteKey) ?? "[]");
    return new Set(Array.isArray(ids) ? ids : []);
  } catch { return new Set(); }
}

export default function VoiceSelectionDialog({ language, selected, gold, suspended, session, clones, catalog, popularity, catalogError,
  onSelect, onClone, onUpgrade, onClose }: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sampleUrls = useRef(new Map<string, string>());
  const request = useRef(0);
  const results = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [favorites, setFavorites] = useState(loadFavorites);
  const [progress, setProgress] = useState(0);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState("");

  useEffect(() => {
    return () => {
      request.current++;
      audioRef.current?.pause();
      audioRef.current = null;
      for (const url of sampleUrls.current.values()) URL.revokeObjectURL(url);
      sampleUrls.current.clear();
    };
  }, []);
  useEffect(() => {
    if (suspended) stopPreview();
  }, [suspended]);

  function stopPreview() {
    request.current++;
    audioRef.current?.pause();
    audioRef.current = null;
    setPreviewing(null);
    setPlayingId(null);
    setPreviewError("");
    setProgress(0);
  }

  function playSample(id: string, url: string) {
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.ontimeupdate = () => {
      if (audioRef.current === audio && audio.duration > 0) setProgress(audio.currentTime / audio.duration);
    };
    audio.onended = () => { if (audioRef.current === audio) setPlayingId(null); };
    audio.onerror = () => { if (audioRef.current === audio) { setPlayingId(null); setPreviewError("That sample is unavailable right now."); } };
    setPlayingId(id);
    void audio.play().catch(() => {
      if (audioRef.current === audio) { setPlayingId(null); setPreviewError("Sample ready. Tap play again to hear it."); }
    });
  }

  async function listen(id: NarratorVoice, kind: Kind) {
    const key = keyFor(id, kind);
    stopPreview();
    if (playingId === key || previewing === key) return;
    const current = request.current;
    if (kind === "free") { playSample(key, `/voice-previews/free/${id}__en.m4a`); return; }
    if (kind === "builtin") { playSample(id, voicePreviewPath(id, language)); return; }
    if (kind === "catalog") {
      const entry = catalog?.find((item) => catalogVoiceRef(item.id) === id);
      if (entry?.preview_url) { playSample(id, entry.preview_url); return; }
    }
    const cached = sampleUrls.current.get(id);
    if (cached) { playSample(id, cached); return; }
    setPreviewing(id);
    try {
      const token = await currentSessionAccessToken();
      if (current !== request.current) return;
      if (!token) throw new Error("Sign in to listen to a voice sample.");
      let response: Response;
      if (kind === "catalog" && catalog?.some((item) => catalogVoiceRef(item.id) === id && item.kind === "published")) {
        response = await fetch("/api/public-phonon-tts", { method: "POST",
          headers: { "Content-Type": "application/json", "X-FreeReader-User-Token": token, ...testHeaders(),
            "X-FreeReader-Context": JSON.stringify(telemetryContext("audiobook")) },
          body: JSON.stringify({ texts: [SAMPLE], speed: 1, voice_id: id.slice(8) }) });
      } else if (kind === "catalog") {
        response = await speakPhononCatalog(token, id.slice(8), [SAMPLE], 1);
      } else {
        response = await speakPhononVoice(token, id.slice(7), [SAMPLE], 1);
      }
      if (!response.ok) throw new Error("Voice sample is unavailable. Try again shortly.");
      const blob = await response.blob();
      if (!blob.size || !blob.type.startsWith("audio/")) throw new Error("Voice sample is unavailable. Try again shortly.");
      if (current !== request.current) return;
      const url = URL.createObjectURL(blob);
      sampleUrls.current.set(id, url);
      playSample(id, url);
    } catch (error) {
      if (current === request.current) setPreviewError(error instanceof Error ? error.message : "Voice sample is unavailable.");
    } finally { if (current === request.current) setPreviewing(null); }
  }

  function toggleFavorite(key: string) {
    const next = new Set(favorites);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setFavorites(next);
    try { localStorage.setItem(favoriteKey, JSON.stringify([...next])); } catch { /* Session only. */ }
    if (filter === "Favorites" && (playingId === key || previewing === key)) stopPreview();
  }

  function choice(item: VoiceChoice, kind: Kind, locked = false) {
    const key = keyFor(item.id, kind);
    const active = selected === item.id && !locked;
    const playing = playingId === key;
    const saved = favorites.has(key);
    return <article key={key} title={`${item.name} · ${item.feeling}`} data-selected={active} className={styles.voiceChoice}>
      {(kind !== "clone" || !locked) && <button type="button" className={styles.voiceListen}
        style={{ background: playing ? `conic-gradient(currentColor ${progress * 360}deg, transparent 0)` : undefined }}
        aria-label={`${playing || previewing === key ? "Stop" : "Play"} ${item.name} sample`}
        onClick={() => void listen(item.id, kind)}>
        <span>{previewing === key ? "…" : <ReaderIcon name={playing ? "stop" : "play"} />}</span>
      </button>}
      <button type="button" className={styles.voiceChoose} aria-pressed={active}
        aria-label={locked ? `Get Gold to use ${item.name}` : active ? `${item.name} selected` : `Choose ${item.name}`}
        onClick={() => locked ? onUpgrade() : onSelect(item.id)}>
        <span><span className={styles.voiceName}>{item.name}</span>
          <span className={styles.voiceFeeling}>{item.feeling}{item.accent && ` · ${item.accent}`}</span>
        </span>
        {locked ? <VoiceCrown /> : <span className={styles.voiceIndicator}>{active && <ReaderIcon name="check" />}</span>}
      </button>
      <button type="button" aria-label={`Favorite ${item.name}`} aria-pressed={saved}
        className={styles.voiceFavorite} onClick={() => toggleFavorite(key)}><ReaderIcon name="heart" /></button>
    </article>;
  }

  const english = language === "en";
  const words = search.toLowerCase().trim().split(/\s+/);
  const matches = (item: VoiceChoice, kind: Kind, group: string) => {
    if (filter === "Favorites" && !favorites.has(keyFor(item.id, kind))) return false;
    if (!["All", "Favorites", group, item.gender].includes(filter)) return false;
    const text = `${item.name} ${item.feeling} ${item.accent ?? ""}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
  const freeKind = english ? "free" : "builtin";
  const free = english
    ? (gold ? [] : freeVoiceChoices())
    : (SUPERTONIC_SPEECH_LANGUAGES.has(language) ? freeMultilingualChoices() : []);
  const available = free.filter((item) => matches(item, freeKind, "Free"));
  const premium = goldVoiceChoices(language, catalog ?? [], popularity).filter((item) => matches(item, "builtin", "Gold"));
  const myVoices = (english ? clones?.voices ?? [] : []).filter((item) => item.status === "active")
    .map((item): VoiceChoice => ({ id: phononVoiceRef(item.id), name: item.name, feeling: "Personal", gender: "neutral" }))
    .filter((item) => matches(item, "clone", "My voices"));
  const filters = ["All", "Favorites", ...(!gold && english ? ["Free", "Gold"] : []), "female", "male",
    ...(english ? ["character", "My voices"] : [])];
  function changeResults() {
    stopPreview();
    results.current?.scrollTo(0, 0);
  }

  return <div className={styles.settingsBackdrop} inert={suspended} aria-hidden={suspended} onMouseDown={onClose}>
    <div className={`${styles.voicePopover} ${styles.voiceSelector}`} role="dialog" aria-modal="true" aria-label="Voice selection"
      onMouseDown={(event) => event.stopPropagation()}>
      <div className={styles.voiceSelectorHeader}>
        <h2>Choose a voice</h2>
        <button type="button" onClick={onClose} aria-label="Back to audio settings"><ReaderIcon name="close" /></button>
        <label className={styles.voiceSearch}>
          <ReaderIcon name="search" />
          <input type="search" aria-label="Search voices" placeholder="Search by name, tone or accent" value={search}
            onChange={(event) => { changeResults(); setSearch(event.target.value); }} />
        </label>
        <div className={styles.voiceFilters} role="group" aria-label="Filter voices">
          {filters.map((name) => <button key={name} type="button" aria-pressed={name === filter}
            aria-label={name === "Gold" ? "Gold" : undefined}
            onClick={() => { changeResults(); setFilter(name); }}>
            {name === "Gold" ? <VoiceCrown /> : name === "character" ? "Characters" : name[0].toUpperCase() + name.slice(1)}
          </button>)}
        </div>
      </div>
      {previewError && <p className={styles.voicePreviewError} role="alert">{previewError}</p>}

      <div className={styles.voiceResults} ref={results}>
        {english && (myVoices.length > 0 || filter === "My voices" || filter === "All" && !search) &&
          <section className={styles.voiceCloneSpotlight} aria-label="Your custom voices">
            <div><h3>Your custom voices</h3><p>Create custom voices for your audio.</p></div>
            <button type="button" onClick={onClone} aria-label={session && !gold ? "Manage custom voices · Gold" : undefined}>
              {!session ? "Sign in to create" : gold ? "Create custom voice" : <>Manage custom voices <VoiceCrown /></>}
            </button>
            {myVoices.length > 0 && <div className={styles.voiceGrid}>
              {myVoices.map((item) => choice(item, "clone", !gold))}
            </div>}
          </section>}

        {available.length > 0 && <section className={styles.voiceSection} aria-label="Free voices">
          <div className={styles.voiceSectionTitle}><h3>Free voices</h3></div>
          <div className={styles.voiceGrid}>{available.map((item) => choice(item, freeKind))}</div>
        </section>}

        {premium.length > 0 && <section className={styles.voiceSection} aria-label="Gold voices">
          <div className={styles.voiceSectionTitle}><h3 aria-label="Gold voices"><VoiceCrown /> Voices</h3><span>Most popular first</span></div>
          <div className={styles.voiceGrid}>
            {premium.map((item) => choice(item, isCatalogVoice(item.id) ? "catalog" : "builtin", !gold))}
          </div>
        </section>}
        {!available.length && !premium.length && !myVoices.length && <p role="status">
          {filter === "Favorites" && !search ? "Tap a heart to save a voice here." : "No matching voices."}
        </p>}
        {english && (catalogError ? <p>Some voices could not load. Close and reopen to retry.</p>
          : !catalog ? <p>Loading voices…</p> : null)}
      </div>
    </div>
  </div>;
}
