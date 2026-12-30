"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { MoonIcon, SunIcon, ThemeToggle, useAppearance, type AppTheme } from "../components/Appearance";
import BrandMark from "../components/BrandMark";
import ListeningBook from "./ListeningBook";
import { browseGutenberg, downloadGutenbergBook, gutenbergDetails, gutenbergLanguageName, type GutenbergDetails } from "./gutenberg";
import { isPausedArchiveUrl } from "./pausedSources";
import { chunkText, parseFile, parsePastedText, parseSubscriptionText, parseWebLink, urlFileTypeHint } from "./importers";
import { allItems, feedFolder, license, type Article, type Source } from "./subscriptions";
import FeedFolderPosts from "./FeedFolderPosts";
import { READING_CHUNK_REVISION, rechunkPdfBook } from "./readingChunks";
import { PDF_NARRATION_REVISION, pdfTextFingerprint, refreshPdfNarration } from "./pdfNarration";
import { asImportError, failureCategory, importFailureProperties, ImportError, type ImportFileType, type ImportStage } from "./importErrors";
import { fileTypeHint, IMPORT_ACCEPT } from "./importFormats";
import {
  getAudio as getLocalAudio,
  getWordTimings,
  getNativeSource as getLocalNativeSource,
  listBooks,
  listFolders,
  removeBook,
  requestPersistentStorage,
  saveAudio as saveLocalAudio,
  saveWordTimings,
  saveBook as saveLocalBook,
  saveNativeSource,
  saveFolder,
} from "./storage";
import { normalizeForSpeech, TEXT_PIPELINE_REVISION } from "./speechText";
import { cancelNarration, narrationRoute, synthesize, synthesizeBatch, type NarrationRoute } from "./narration";
import { SpeechCancelledError, ttsLog } from "./ttsDiagnostics";
import { usesMobileSpeech } from "./mobileSpeech";
import { detectSpeechLanguage, supportsWordTimings, SPEECH_LANGUAGES, voiceForLanguage, type SpeechLanguage } from "./speech";
import { catalogVoiceRef, isCatalogVoice, isKokoroVoice, isLightVoice, isPhononVoice, isSupertonicVoice, LIGHT_VOICES, phononVoiceRef, PUBLIC_PARKER_VOICE, voiceDisplayName, type NarratorVoice } from "./voices";
import type { GutenbergBook, LibraryBook, LibraryFolder, ParsedBook } from "./types";
import { flushTelemetry, recordTelemetry as recordConsumerTelemetry, type TelemetryProperties } from "./telemetry";
import consumerPosthog from "posthog-js";
import styles from "./reader.module.css";
import Link from "next/link";
import ReaderIcon from "./ReaderIcon";
import { supabaseClient } from "./supabase";
import EmailAuthForm from "./EmailAuthForm";
import { usePasswordRecovery } from "../components/PasswordRecovery";
import { isPasswordRecoveryUrl } from "./passwordRecovery";
import { synchronizeLibrary } from "./accountSync";
import ScanDialog from "./ScanDialog";
import { deleteScan, downloadScanPdf } from "./scanClient";
import { fetchUsage, linkInstallation, optInToGoldOffer } from "./usage";
import { ENHANCED_FEATURES, ENHANCED_PLANS, ENHANCED_TIER_NAME, ENHANCED_TRIAL_DAYS, isEnhancedPlan, type EnhancedInterval } from "./enhanced";
import { startCheckout, startGoldOfferCheckout, startSignupOfferCheckout, startChristmasOfferCheckout } from "./billing";
import { AUTH_PAYWALL_KEY, GOLD_OFFER_RETURN_KEY } from "./goldOffer";
import GoldDialog from "./GoldDialog";
import { newPaywall, rememberPaywall, resumePaywall, trackCheckoutReturn, trackPaywall, type Paywall, type PaywallTrigger } from "./paywall";
import ChristmasOfferBanner from "./ChristmasOfferBanner";
import { christmasOfferLive } from "./christmasOffer";
import { useChristmasOfferLive } from "./useChristmasOfferLive";
import PhononDialog from "./PhononDialog";
import VoiceSelectionDialog from "./VoiceSelectionDialog";
import { listPhononCatalog, listPhononVoices, type PhononCatalog, type PublishedCatalog } from "./phonon";
import { currentSessionAccessToken } from "./authToken";
import ReaderAccountMenu from "./ReaderAccountMenu";
import OAuthButton from "./OAuthButton";
import { forgetPendingLicense, pendingLicense, redeemLicense, rememberPendingLicense } from "./licenses";
import { authReturnPending, isAuthCallbackUrl } from "./authCallback";
import type { Session } from "@supabase/supabase-js";
import { takeAuthorReturn } from "../authors/oauthReturn";
import { assetUrl } from "../authors/model";
import { deleteLibraryFolder, folderContents } from "./folderDeletion";
import { paginateLibrary } from "./libraryPagination";
import { libraryTimeRemaining } from "./libraryReadingTime";
import { prepareCoverArt } from "./coverArt";
import { matchWordTimings, wordAtTime, type SpokenWord, type TimedSpokenWord, type WordTiming } from "./spokenWord";
import { disconnectLms, fetchLmsConnections, LMS_LABELS, LmsError, lmsImportErrorMessage,
  registerDropboxSelection, registerOneDriveSelection, registerOneDriveSession, setLmsDriveItem,
  startLmsAuthorization, startLmsDrivePick, syncLmsProvider,
  type LmsConnection, type LmsConnectionsResponse, type LmsFile, type LmsProvider } from "./lms";
import { cloudProviderForSourceIdentifier, folderFileCounts, isCloudSourceIdentifier, listReaderLibrary } from "./driveLibrary";
import DrivePicker, { DriveLogo, FileCount } from "./DrivePicker";
import CloudPicker, { DropboxLogo, OneDriveLogo } from "./CloudPicker";
import SubscriptionsDialog from "./SubscriptionsDialog";
import { NotificationButton, NotificationsDialog } from "./Notifications";
import { useNotifications } from "./useNotifications";
import { chooseDropboxFiles, loadDropboxChooser } from "./dropboxChooser";
import { CloudImportError } from "./cloudImport";
import { connectOneDrive as connectOneDriveAccount, currentOneDriveSession, forgetOneDriveSession,
  getOneDriveRetrievalToken, openOneDrivePicker, prepareOneDrive, restoreOneDriveSession } from "./oneDrivePicker";
import ContinuousReader from "./ContinuousReader";
import ReadingSettingsPopover from "./ReadingSettingsPopover";
import { prepareReading, nextReadingBlock, readingOptions, readingWordTimings, readingTextFingerprint, type ReadingOptions, type TextExclusion, type ReadingPassage } from "./readingOptions";
import { readingColors, READING_BACKGROUNDS, type ReadingBackground } from "./readingAppearance";
import { ACCOUNT_PREFERENCES_FIELD, DEFAULT_READER_PREFERENCES, parseReaderPreferences,
  preferredVoiceForBook, readReaderPreferences, saveReaderPreferences, withWordHighlighting, wordHighlightingEnabled, type ReaderPreferences } from "./readerPreferences";

const NativeDocumentReader = dynamic(() => import("./NativeDocumentReader"), { ssr: false });
const PENDING_FEED = "freereader:pending-feed";
type ReadingView = "native" | "ereader";

type Panel = "voice" | "voicePicker" | "clone" | "font" | "readingSettings" | "url" | "gutenberg" | "freeBooks" | "folder" | "deleteFolder" | "add" | "paste" | "lms" | "dropbox" | "onedrive" | "subscriptions" | "notifications" | null;
// Backend English synthesis is batched: several short passages share one round trip.
const BATCH_MAX_BLOCKS = 2;
const BATCH_MAX_CHARS = 1200;
// The library/reader upgrade banner, floating button, and library header button
// are shown to readers who have not subscribed yet.
const SHOW_UPGRADE_PROMPTS = true;
const GOLD_OFFER_PENDING_KEY = "freereader-gold-offer-opt-in-pending";
const FREE_LISTENING_LOGIN = "freereaderFreeListeningLogin";
const LICENSE_CODE = /^[A-Z0-9]{8}$/;

function clearPendingLicense() {
  forgetPendingLicense();
  const url = new URL(window.location.href);
  if (url.searchParams.has("redeem")) {
    url.searchParams.delete("redeem");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }
}
type PreparedAudio = {
  blob: Blob; provider: string; model: string; cached: boolean; duration: number;
  wordTimings?: WordTiming[];
  generationStartedAt?: number;
};
export type ManagedReader = {
  original: Blob;
  speechRate?: number;
  exitLabel: string;
  exit: () => void;
  header?: ReactNode;
  save: (book: LibraryBook, speechRate: number) => Promise<void>;
  event: (name: string, properties: TelemetryProperties) => void;
  generate: (book: LibraryBook, index: number, options: { voice: NarratorVoice; language: SpeechLanguage; speed: number }, needed: () => boolean) => Promise<PreparedAudio>;
};
type PendingAudio = { promise: Promise<PreparedAudio>; request: { isCurrent: () => boolean } };
type ActiveAudio = { bookId: string; index: number; url: string; words: TimedSpokenWord[] };
type FeaturedBook = { id: string; slug: string; title: string; description: string; author_name: string; cover_path: string | null; reads: number };

const gutenbergCategories = [
  [649, "Classics"], [644, "Adventure"], [640, "Mystery"], [639, "Romance"],
  [638, "Sci-Fi & Fantasy"], [636, "Young Readers"], [643, "Biographies"], [637, "Poetry"],
] as const;

const DRIVE_ERROR_CODES = new Set([
  "access_denied", "account_mismatch", "oauth_failed", "invalid_state", "no_files_selected",
  "not_connected", "picker_unavailable", "file_limit_reached", "folder_unavailable",
  "invalid_folder", "folder_import_unavailable", "browse_unavailable", "unsupported_file",
  "file_too_large", "storage_failed", "no_readable_text", "parse_failed", "download_failed",
  "empty_file", "invalid_file_id", "invalid_authorization_url", "invalid_drive_listing",
  "invalid_lms_tree", "invalid_instance_url", "lms_not_configured", "lms_unavailable",
  "provider_not_configured", "provider_unavailable", "provider_access_denied",
  "provider_not_found", "provider_request_failed", "provider_invalid_response",
  "reconnect_required", "partial_import", "sync_failed", "import_unknown",
  "no_supported_files", "link_expired",
]);

function driveTelemetryErrorCode(code: string, fallback: string): string {
  return DRIVE_ERROR_CODES.has(code) ? code : fallback;
}

function driveTelemetryErrorCategory(code: string, context: "connection" | "picker" | "import" = "import"): string {
  if (context === "connection") {
    if (code === "access_denied" || code === "account_mismatch") return "permission_denied";
    if (["provider_not_configured", "lms_not_configured", "provider_unavailable", "not_connected"].includes(code)) return "unavailable";
    return "unknown";
  }
  if (context === "picker") {
    if (code === "access_denied" || code === "no_files_selected") return "cancelled";
    if (code === "account_mismatch") return "permission_denied";
    if (["provider_not_configured", "lms_not_configured", "provider_unavailable", "not_connected", "picker_unavailable", "lms_unavailable"].includes(code)) return "unavailable";
    return "unknown";
  }
  if (code === "reconnect_required" || code === "provider_access_denied") return "permission_denied";
  if (code === "unsupported_file" || code === "no_supported_files") return "unsupported";
  if (code === "file_too_large") return "file_too_large";
  if (code === "storage_failed") return "storage";
  if (code === "no_readable_text") return "no_text";
  if (["download_failed", "provider_unavailable", "provider_request_failed", "lms_unavailable",
    "provider_not_found", "provider_not_configured", "lms_not_configured", "folder_unavailable",
    "invalid_folder", "folder_import_unavailable", "browse_unavailable", "picker_unavailable",
    "not_connected", "link_expired"].includes(code)) return "unavailable";
  if (["parse_failed", "empty_file", "invalid_file_id", "invalid_authorization_url", "invalid_state",
    "provider_invalid_response", "invalid_drive_listing", "invalid_lms_tree", "invalid_instance_url"].includes(code)) return "invalid_content";
  return "unknown";
}

type DriveSyncTrigger = "app_entry" | "automatic" | "manual" | "picker_return" | "selection";

function watchesCloudFiles(connection: LmsConnection) {
  if (connection.status !== "connected") return false;
  // Dropbox and OneDrive currently grant access only to explicit file picks.
  // Only poll a folder when the provider actually grants a folder watch.
  if (connection.provider === "google_drive") return !!(connection.watchFolderId || connection.watchedFileIds?.length);
  return (connection.provider === "dropbox" || connection.provider === "onedrive") && !!connection.watchFolderId;
}

function cloudPickerErrorMessage(provider: LmsProvider, error: unknown): string {
  const label = LMS_LABELS[provider];
  if (error instanceof CloudImportError) {
    switch (error.code) {
      case "cancelled": return provider === "onedrive" ? "Microsoft sign-in was cancelled." : "Selection was cancelled.";
      case "popup_blocked": return "Allow popups for FreeReader and try again.";
      case "unsupported_browser": return provider === "dropbox"
        ? "Dropbox file chooser isn't supported in this browser."
        : "Microsoft OneDrive isn't supported in this browser.";
      case "admin_consent_required": return "Your organization needs an administrator to approve FreeReader's Microsoft OneDrive read access.";
      case "consent_required": return "Microsoft needs permission to browse your OneDrive. Click Connect Microsoft OneDrive again and choose Work or school account to allow read-only access.";
      case "account_mismatch": return error.message;
      case "permission_denied": return provider === "onedrive"
        ? "Microsoft OneDrive permissions weren't granted. Try again and allow read-only access."
        : `Access to ${label} was denied.`;
      case "session_expired": return "Your Microsoft OneDrive session expired. Disconnect and reconnect Microsoft OneDrive to choose files again.";
      case "no_supported_files": return `No supported ${label} files were selected. Choose PDF, EPUB, DOCX, TXT, HTML, or Markdown files.`;
      case "file_too_large": return `A ${label} file is larger than the 100 MB import limit.`;
      case "provider_unavailable": return `${label} is unavailable right now. Try again.`;
      case "provider_not_configured": return `${label} isn't configured on this server.`;
      case "invalid_selection": return "Microsoft OneDrive returned an invalid file selection. Try again.";
      default: return `Couldn't open ${label} file picker. Try again.`;
    }
  }
  if (error instanceof LmsError) return lmsImportErrorMessage(provider, error.code);
  return `Couldn't import from ${label}. Try again.`;
}

function cloudTelemetryCode(code: string): string {
  if (code === "admin_consent_required" || code === "permission_denied" || code === "consent_required") return "provider_access_denied";
  if (code === "account_mismatch") return "account_mismatch";
  if (code === "popup_blocked") return "picker_unavailable";
  if (code === "unsupported_browser") return "provider_unavailable";
  if (code === "cancelled") return "access_denied";
  return driveTelemetryErrorCode(code, "oauth_failed");
}

function documentSourceProperties(book: LibraryBook): TelemetryProperties {
  const provider = cloudProviderForSourceIdentifier(book.sourceIdentifier);
  return provider ? { document_source: provider } : {};
}

function documentProperties(book: LibraryBook): TelemetryProperties {
  return {
    ...documentSourceProperties(book),
    document_id: book.id,
    file_type: book.format,
    file_size_bytes: book.size,
    block_count: book.blocks.length,
    chapter_count: book.chapters.length,
    language: languageForBook(book),
  };
}

function languageForBook(book: LibraryBook): SpeechLanguage {
  if (book.language) return book.language;
  const sample = book.blocks.map((block) => block.text).join(" ").slice(0, 20_000);
  return detectSpeechLanguage(sample) ?? "en";
}

function wordCount(book: LibraryBook, passages: Pick<ReadingPassage, "text">[] = prepareReading(book)): number {
  return passages.reduce((total, passage) => total + (passage.text ? passage.text.split(/\s+/).length : 0), 0);
}

function formatBytes(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1_000))} KB`;
  return `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`;
}

function BookCover({ book }: { book: LibraryBook }) {
  const [source, setSource] = useState<string>();
  useEffect(() => {
    if (!book.cover) {
      setSource(undefined);
      return;
    }
    const objectUrl = URL.createObjectURL(book.cover);
    setSource(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [book.cover]);
  if (source) return <img className={styles.coverImage} src={source} alt="" />;
  // Keep the jacket the same when the book moves between shelves and the reader.
  let seed = 0;
  for (const char of book.id) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  return (
    <span className={styles.cover} data-jacket={seed % 6}>
      <svg aria-hidden="true" viewBox="0 0 60 84" preserveAspectRatio="none">
        <g transform={seed % 2 ? "translate(60 0) scale(-1 1)" : undefined}>
          <circle cx="40" cy="36" r="11" fill="#ffefbf" />
          <path fill="#fff" opacity=".38" d="M0 30Q17 55 60 38V84H0Z" />
          <path fill="currentColor" opacity=".66" d="M0 62C21 59 35 35 60 42V84H0Z" />
          <path fill="currentColor" d="M0 49Q32 51 60 72V84H0Z" />
          <path fill="none" stroke="#fff" opacity=".35" d="M0 54Q31 56 60 77M0 59Q31 61 60 82" />
        </g>
      </svg>
      <small>{book.format}</small>
    </span>
  );
}

function GutenbergCover({ book, preview = false }: { book: GutenbergBook; preview?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!book.coverUrl || failed) return <span className={preview ? styles.previewCover : styles.miniCover}>PG</span>;
  return <img className={preview ? styles.previewCover : undefined} src={book.coverUrl} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

function readingProgress(book: LibraryBook, fractionWithinBlock = 0, passages: Pick<ReadingPassage, "text">[] = prepareReading(book)): number {
  const total = wordCount(book, passages);
  if (!total) return 0;
  const completed = book.blocks.reduce((sum, block) => {
    const text = passages[block.index]?.text ?? "";
    const words = text ? text.split(/\s+/).length : 0;
    if (block.index < book.position.blockIndex) return sum + words;
    if (block.index === book.position.blockIndex) return sum + words * fractionWithinBlock;
    return sum;
  }, 0);
  return Math.min(1, completed / total);
}

function progressPercent(progress: number) {
  const percent = Math.round(progress * 100);
  return progress > 0 && percent === 0 ? "<1%" : `${percent}%`;
}

function makeBook(
  parsed: ParsedBook,
  sourceName: string,
  size: number,
  sourceIdentifier?: string,
  parentId?: string,
): LibraryBook {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    ...parsed,
    chunkingRevision: READING_CHUNK_REVISION,
    sourceName,
    sourceIdentifier,
    parentId,
    size,
    createdAt: now,
    updatedAt: now,
    position: { blockIndex: 0, offsetSeconds: 0, speed: 1, updatedAt: now },
  };
}

function orderedFolders(folders: LibraryFolder[], parentId?: string, seen = new Set<string>()): LibraryFolder[] {
  return folders
    .filter((folder) => folder.parentId === parentId && !seen.has(folder.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((folder) => {
      const nextSeen = new Set(seen).add(folder.id);
      return [folder, ...orderedFolders(folders, folder.id, nextSeen)];
    });
}

function folderPath(folder: LibraryFolder, folders: LibraryFolder[]): string {
  const names = [folder.name];
  const seen = new Set([folder.id]);
  let parentId = folder.parentId;
  while (parentId) {
    const parent = folders.find((value) => value.id === parentId);
    if (!parent || seen.has(parent.id)) break;
    names.unshift(parent.name);
    seen.add(parent.id);
    parentId = parent.parentId;
  }
  return names.join(" / ");
}

function folderDepth(folder: LibraryFolder, folders: LibraryFolder[]): number {
  let depth = 0;
  const seen = new Set([folder.id]);
  let parentId = folder.parentId;
  while (parentId) {
    const parent = folders.find((value) => value.id === parentId);
    if (!parent || seen.has(parent.id)) break;
    depth += 1;
    seen.add(parent.id);
    parentId = parent.parentId;
  }
  return depth;
}

function ThemeSwitch({ theme, onChange }: { theme: AppTheme; onChange: (theme: AppTheme) => void }) {
  return (
    <div className={styles.themeSwitch} role="group" aria-label="Appearance">
      <button type="button" className={styles.themeChoice} aria-pressed={theme === "light"} onClick={() => onChange("light")}>
        <SunIcon />
        <span>Light</span>
      </button>
      <button type="button" className={styles.themeChoice} aria-pressed={theme === "dark"} onClick={() => onChange("dark")}>
        <MoonIcon />
        <span>Dark</span>
      </button>
    </div>
  );
}

export default function FreeReaderApp({ initialBook, managed }: { initialBook?: LibraryBook; managed?: ManagedReader } = {}) {
  const managedAudio = useRef(new Map<string, PreparedAudio>());
  const currentSpeechRate = useRef(managed?.speechRate ?? 1);
  const posthog = managed ? { capture: (..._args: unknown[]) => {}, captureException: (..._args: unknown[]) => {} } : consumerPosthog;
  const recordTelemetry = (name: string, properties: TelemetryProperties = {}) => managed ? managed.event(name, properties) : recordConsumerTelemetry(name, properties);
  const saveBook = (book: LibraryBook) => managed ? managed.save(book, currentSpeechRate.current) : saveLocalBook(book);
  const getNativeSource = async (id: string) => {
    if (managed) return id === initialBook?.id ? managed.original : null;
    const local = await getLocalNativeSource(id);
    if (local || !books.some((book) => book.id === id && book.sourceIdentifier?.startsWith("scan:"))) return local;
    const pdf = await downloadScanPdf(id);
    await saveNativeSource(id, pdf);
    return pdf;
  };
  const getAudio = (key: string) => managed ? Promise.resolve(managedAudio.current.get(key)?.blob ?? null) : getLocalAudio(key);
  const saveAudio = async (key: string, blob: Blob, prepared?: PreparedAudio) => {
    if (!managed) return saveLocalAudio(key, blob);
    if (prepared) managedAudio.current.set(key, prepared);
    if (managedAudio.current.size > 16) managedAudio.current.delete(managedAudio.current.keys().next().value!);
  };
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [scanOpen, setScanOpen] = useState(false);
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderDeleteError, setFolderDeleteError] = useState("");
  const [librarySearch, setLibrarySearch] = useState("");
  const [returnToSubscriptions, setReturnToSubscriptions] = useState(false);
  const [feedFilters, setFeedFilters] = useState(allItems);
  const [guestFeed, setGuestFeed] = useState("");
  const subscriptionsTrigger = useRef<HTMLButtonElement>(null);
  const [librarySort, setLibrarySort] = useState("recent");
  const [libraryPage, setLibraryPage] = useState(1);
  const [libraryGridHeight, setLibraryGridHeight] = useState(0);
  const libraryGridRef = useRef<HTMLDivElement>(null);
  const libraryMainRef = useRef<HTMLElement>(null);
  const libraryToolbarRef = useRef<HTMLDivElement>(null);
  const pageScrollPending = useRef(false);
  useEffect(() => { setLibraryPage(1); setLibraryGridHeight(0); }, [activeFolderId, librarySearch, librarySort]);
  useLayoutEffect(() => {
    if (!pageScrollPending.current) return;
    pageScrollPending.current = false;
    const main = libraryMainRef.current;
    if (main && main.scrollHeight > main.clientHeight + 1) main.scrollTo({ top: 0, behavior: "instant" });
    else libraryToolbarRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [libraryPage]);
  const [textSize, setTextSize] = useState(20);
  const [compactSpacing, setCompactSpacing] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 800px)");
    const update = () => setCompactSpacing(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [mobileToolsExpanded, setMobileToolsExpanded] = useState(false);
  const [mobilePlayerExpanded, setMobilePlayerExpanded] = useState(false);
  const [fullScreenReading, setFullScreenReading] = useState(false);
  const fullScreenTrigger = useRef<HTMLButtonElement>(null);
  const fullScreenExit = useRef<HTMLButtonElement>(null);
  function exitFullScreenReading() {
    setFullScreenReading(false);
    requestAnimationFrame(() => fullScreenTrigger.current?.focus());
  }
  useEffect(() => {
    if (!fullScreenReading) return;
    const previousOverflow = document.documentElement.style.overflow;
    const previousReaderMode = document.body.getAttribute("data-reader-fullscreen");
    document.documentElement.style.overflow = "hidden";
    document.body.setAttribute("data-reader-fullscreen", "true");
    fullScreenExit.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); exitFullScreenReading(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.documentElement.style.overflow = previousOverflow;
      if (previousReaderMode === null) document.body.removeAttribute("data-reader-fullscreen");
      else document.body.setAttribute("data-reader-fullscreen", previousReaderMode);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [fullScreenReading]);
  const [readingView, setReadingView] = useState<ReadingView>("native");
  const [nativeSource, setNativeSource] = useState<{ bookId: string; source: Blob | null } | null>(null);
  const nativeSourceRef = useRef(nativeSource);
  const [attachingSource, setAttachingSource] = useState(false);
  const [sourceError, setSourceError] = useState("");
  const nativeFileInput = useRef<HTMLInputElement>(null);
  const [theme, changeTheme] = useAppearance();
  const [organizingBook, setOrganizingBook] = useState<LibraryBook | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverError, setCoverError] = useState("");
  const [importingBookId, setImportingBookId] = useState<string | null>(null);
  const [selected, setSelected] = useState<LibraryBook | null>(initialBook ?? null);
  const [navigationJump, setNavigationJump] = useState<{ bookId: string; index: number; revision: number } | null>(null);
  const navigationJumpRevision = useRef(0);
  // Async media events must use the latest cursor, including changes before React renders.
  const selectedRef = useRef<LibraryBook | null>(initialBook ?? null);
  const bookOpenEpoch = useRef(0);
  useEffect(() => {
    setMobileToolsExpanded(false);
    setMobilePlayerExpanded(false);
  }, [selected?.id]);
  useEffect(() => {
    if (!selected || !["epub", "pdf"].includes(selected.format)) return;
    let cancelled = false;
    setSourceError("");
    nativeSourceRef.current = null;
    setNativeSource(null);
    void getNativeSource(selected.id).catch(() => null).then((source) => {
      if (cancelled) return;
      nativeSourceRef.current = { bookId: selected.id, source };
      setNativeSource(nativeSourceRef.current);
      let preference: string | null = null;
      try { preference = localStorage.getItem(`freereader-view:${selected.id}`); } catch { /* Storage may be restricted. */ }
      const defaultView = isCloudSourceIdentifier(selected.sourceIdentifier) ? "native" : preferencesRef.current.defaultView;
      setReadingView(!source || (preference ?? defaultView) === "ereader" ? "ereader" : "native");
    });
    return () => { cancelled = true; };
  }, [selected?.id, selected?.driveModifiedAt, selected?.format]);
  const [panel, setPanel] = useState<Panel>(null);
  const [readingSelection, setReadingSelection] = useState<TextExclusion | null>(null);
  const settingsOpen = panel === "voice" || panel === "voicePicker" || panel === "clone" || panel === "font" || panel === "readingSettings";
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const { active: recoveringPassword, suppressPromotions } = usePasswordRecovery();
  const [accountSession, setSession] = useState<Session | null>(null);
  const session = recoveringPassword ? null : accountSession;
  const notifications = useNotifications(managed || initialBook ? undefined : session?.user.id,
    session?.access_token, books, panel === "subscriptions");
  const [authReady, setAuthReady] = useState(false);
  const [accountNoticeDismissed, setAccountNoticeDismissed] = useState(false);
  const christmasLive = useChristmasOfferLive();
  useEffect(() => {
    try { setAccountNoticeDismissed(localStorage.getItem("freereader-library-reminder-dismissed") === "true"); } catch { /* Storage may be restricted. */ }
  }, []);
  const [localRevision, setLocalRevision] = useState(0);
  const [plan, setPlan] = useState<string>("free");
  const [billingSource, setBillingSource] = useState<"stripe" | "apple" | "license">("stripe");
  const [planReady, setPlanReady] = useState(false);
  const [phononCatalog, setPhononCatalog] = useState<PhononCatalog | null>(null);
  const [goldCatalog, setGoldCatalog] = useState<PublishedCatalog | null>(null);
  const [goldCatalogError, setGoldCatalogError] = useState(false);
  const [upgradeWall, setUpgradeWall] = useState<Paywall | null>(null);
  const upgradeOpen = !!upgradeWall;
  function openUpgrade(trigger: PaywallTrigger) {
    if (managed || recoveringPassword) return;
    const wall = newPaywall(trigger);
    setUpgradeWall(current => current ?? wall);
  }
  function dismissUpgrade() {
    if (upgradeWall) trackPaywall(upgradeWall, "dismiss");
    setUpgradeWall(null);
    setUpgradeError("");
  }
  const [redeemOpen, setRedeemOpen] = useState(false);
  const [redeemCode, setRedeemCode] = useState("");
  const [redeemInput, setRedeemInput] = useState("");
  const [redeemError, setRedeemError] = useState("");
  const [redeemBusy, setRedeemBusy] = useState(false);
  const redeemAttempt = useRef("");
  const [loginOpen, setLoginOpen] = useState(false);
  const signingInForFeeds = panel === "subscriptions" && loginOpen && !session;

  useEffect(() => {
    if (panel !== "subscriptions" || session) setGuestFeed("");
    if (panel === "subscriptions" && session) setLoginOpen(false);
  }, [panel, session]);

  // Accept existing links and OAuth returns without navigating away from the library.
  useEffect(() => {
    if (managed || initialBook || !authReady || selected) return;
    const openLinkedDialog = () => {
      const url = new URL(window.location.href);
      if (url.hash !== "#subscriptions" && url.searchParams.get("view") !== "subscriptions") return;
      if (url.hash === "#subscriptions") url.hash = "";
      if (url.searchParams.get("view") === "subscriptions") {
        url.searchParams.delete("view");
        try {
          const draft = sessionStorage.getItem(PENDING_FEED);
          sessionStorage.removeItem(PENDING_FEED);
          if (draft) {
            const { address, expires } = JSON.parse(draft);
            if (expires > Date.now() && typeof address === "string") setGuestFeed(address);
          }
        } catch { /* The user can still paste the link after signing in. */ }
      }
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      setPanel("subscriptions");
    };
    openLinkedDialog();
    window.addEventListener("hashchange", openLinkedDialog);
    return () => window.removeEventListener("hashchange", openLinkedDialog);
  }, [managed, initialBook, authReady, selected]);
  const [loginError, setLoginError] = useState("");
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof fetchUsage>> | null>(null);
  const [usageOwner, setUsageOwner] = useState<string | null>(null);
  const refreshUsage = useRef(() => {});
  const remainingAudio = useRef<number | undefined>(undefined);
  const [upgradeInterval, setUpgradeInterval] = useState<EnhancedInterval>("yearly");
  const [upgradeError, setUpgradeError] = useState("");
  const [goldOfferActive, setGoldOfferActive] = useState<"gold50" | "gold25" | "christmas" | null>(null);
  const [goldOfferError, setGoldOfferError] = useState("");
  const [goldOfferAttempt, setGoldOfferAttempt] = useState(0);
  const goldOfferStarted = useRef(false);
  const offerWall = useRef<Paywall | undefined>(undefined);
  const resumingCheckout = useRef(false);
  const enhanced = isEnhancedPlan(plan);
  const localRevisionRef = useRef(0);
  const syncRunning = useRef(false);
  const [importErrorMessage, setImportErrorMessage] = useState("");
  const [lmsConnections, setLmsConnections] = useState<LmsConnectionsResponse | null>(null);
  const [lmsLoading, setLmsLoading] = useState(false);
  const [lmsBusy, setLmsBusy] = useState(false);
  const [lmsSyncing, setLmsSyncing] = useState<LmsProvider | null>(null);
  const [lmsError, setLmsError] = useState("");
  const [lmsNote, setLmsNote] = useState("");
  const [driveImport, setDriveImport] = useState<string | null>(null);
  const [driveCompleted, setDriveCompleted] = useState(new Set<string>());
  const [driveReturn, setDriveReturn] = useState<{ status: string; reason: string; flow: string; count: number | null } | null>(null);
  const driveSession = useRef<AbortController | null>(null);
  const [cloudSyncCompleted, setCloudSyncCompleted] = useState(false);
  const lmsAutoSyncDone = useRef(false);
  const driveWork = useRef<Promise<unknown> | null>(null);
  const [url, setUrl] = useState("");
  const [pastedTitle, setPastedTitle] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<number | "indie" | undefined>();
  const [gutenberg, setGutenberg] = useState<GutenbergBook[]>([]);
  const [featuredBooks, setFeaturedBooks] = useState<FeaturedBook[]>([]);
  const [previewBook, setPreviewBook] = useState<FeaturedBook | null>(null);
  const [previewGutenberg, setPreviewGutenberg] = useState<GutenbergBook | null>(null);
  const [gutenbergPreviewDetails, setGutenbergPreviewDetails] = useState<GutenbergDetails | null>(null);
  const [gutenbergPreviewLoading, setGutenbergPreviewLoading] = useState(false);
  const [gutenbergPreviewError, setGutenbergPreviewError] = useState("");
  const [previewExcerpt, setPreviewExcerpt] = useState<string[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [voice, setVoice] = useState<NarratorVoice>(initialBook?.preferredVoice ?? "af_heart");
  const steps = 12;
  const [speechRate, setSpeechRate] = useState(managed?.speechRate ?? 1);
  currentSpeechRate.current = speechRate;
  const appliedSpeechRate = useRef(managed?.speechRate ?? 1);
  const [settingsRevision, setSettingsRevision] = useState(0);
  const resumeAfterSettings = useRef<{ bookId: string; index: number; offset: number } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [openDyslexic, setOpenDyslexic] = useState(false);
  const [preferences, setPreferences] = useState<ReaderPreferences>(DEFAULT_READER_PREFERENCES);
  const highlightSpokenWords = wordHighlightingEnabled(preferences, selected ? languageForBook(selected) : "en",
    selected ? supportsWordTimings(languageForBook(selected), enhanced) : true);
  const preferencesRef = useRef(preferences);
  const preferenceOwner = useRef<string | undefined>(undefined);
  const preferenceEdits = useRef(0);
  const preferenceWrites = useRef(Promise.resolve());
  const preferenceSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [audioProgress, setAudioProgress] = useState(0);
  const [spoken, setSpoken] = useState<{ bookId: string; index: number; word: SpokenWord } | null>(null);
  const [ttsProgress, setTtsProgress] = useState<number | undefined>();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const dialogTrigger = useRef<HTMLElement | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const activeAudio = useRef<ActiveAudio | null>(null);
  const wordFrame = useRef<number | null>(null);
  const lastWord = useRef<{ source: ActiveAudio; start: number } | null>(null);
  const audioUrl = useRef<string | null>(null);
  const pendingAudio = useRef(new Map<string, PendingAudio>());
  const playbackEpoch = useRef(0);
  const wantsPlayback = useRef(false);
  const generationEpoch = useRef(0);
  // Cold start: the very first passage is requested alone so audio can begin playing
  // quickly; later look-ahead requests batch several passages per backend call.
  const audioPrimed = useRef(false);
  const playedBooks = useRef(new Set<string>());
  const playableBooks = useRef(new Set<string>());
  function applyPreferences(value: ReaderPreferences) {
    preferencesRef.current = value;
    setPreferences(value);
    setOpenDyslexic(value.openDyslexic);
    setTextSize(value.textSize);
    if (!managed) {
      appliedSpeechRate.current = value.speakingSpeed;
      setSpeechRate(value.speakingSpeed);
    }
    const book = selectedRef.current;
    if (book) {
      const language = languageForBook(book);
      setVoice(voiceForLanguage(preferredVoiceForBook(book, value, language) ?? "af_heart", language));
      if (nativeSourceRef.current?.bookId === book.id && nativeSourceRef.current.source) {
        let bookView: string | null = null;
        try { bookView = localStorage.getItem(`freereader-view:${book.id}`); } catch { /* Browser storage may be restricted. */ }
        if (!bookView) setReadingView(isCloudSourceIdentifier(book.sourceIdentifier) ? "native" : value.defaultView);
      }
    }
  }

  function uploadPreferences(value: ReaderPreferences, ownerId: string) {
    preferenceWrites.current = preferenceWrites.current.catch(() => {}).then(async () => {
      if (preferenceOwner.current !== ownerId) return;
      const { error } = await supabaseClient()!.auth.updateUser({ data: { [ACCOUNT_PREFERENCES_FIELD]: value } });
      if (error) throw error;
    });
    void preferenceWrites.current.catch(() => { /* The account-scoped browser copy is retained for retry. */ });
  }

  function changePreferences(change: (current: ReaderPreferences) => ReaderPreferences) {
    preferenceEdits.current += 1;
    const previousTime = Date.parse(preferencesRef.current.updatedAt) || 0;
    const next = { ...change(preferencesRef.current), updatedAt: new Date(Math.max(Date.now(), previousTime + 1)).toISOString() };
    applyPreferences(next);
    const ownerId = preferenceOwner.current;
    saveReaderPreferences(next, ownerId);
    if (preferenceSaveTimer.current) clearTimeout(preferenceSaveTimer.current);
    if (ownerId) preferenceSaveTimer.current = setTimeout(() => {
      preferenceSaveTimer.current = null;
      uploadPreferences(preferencesRef.current, ownerId);
    }, 400);
  }

  useEffect(() => {
    if (!authReady && !managed) return;
    const ownerId = managed ? undefined : session?.user.id;
    if (preferenceSaveTimer.current) clearTimeout(preferenceSaveTimer.current);
    preferenceSaveTimer.current = null;
    preferenceOwner.current = ownerId;
    const cached = readReaderPreferences(ownerId);
    applyPreferences(cached ?? DEFAULT_READER_PREFERENCES);
    if (!ownerId) return;
    let cancelled = false;
    const refresh = async () => {
      const edits = preferenceEdits.current;
      const { data, error } = await supabaseClient()!.auth.getUser();
      if (cancelled || preferenceOwner.current !== ownerId || error || data.user?.id !== ownerId) return;
      const remote = parseReaderPreferences(data.user.user_metadata?.[ACCOUNT_PREFERENCES_FIELD]);
      const local = readReaderPreferences(ownerId);
      if (!remote && !local) {
        const guest = readReaderPreferences();
        if (guest && edits === preferenceEdits.current) {
          saveReaderPreferences(guest, ownerId);
          applyPreferences(guest);
          uploadPreferences(guest, ownerId);
        }
      } else if (local && (!remote || Date.parse(local.updatedAt) > Date.parse(remote.updatedAt))) {
        if (edits === preferenceEdits.current) applyPreferences(local);
        uploadPreferences(local, ownerId);
      } else if (remote && edits === preferenceEdits.current) {
        const previous = preferencesRef.current;
        saveReaderPreferences(remote, ownerId);
        applyPreferences(remote);
        if (JSON.stringify(previous.pronunciations) !== JSON.stringify(remote.pronunciations)) invalidateReadingAudio();
        else if (previous.speakingSpeed !== remote.speakingSpeed || selectedRef.current
          && preferredVoiceForBook(selectedRef.current, previous, languageForBook(selectedRef.current))
            !== preferredVoiceForBook(selectedRef.current, remote, languageForBook(selectedRef.current))) {
          continueAfterSettingsChange();
        }
      }
    };
    void refresh().catch(() => { /* Continue with account-scoped browser preferences. */ });
    const onFocus = () => { if (!cancelled) void refresh().catch(() => {}); };
    window.addEventListener("focus", onFocus);
    return () => { cancelled = true; window.removeEventListener("focus", onFocus); };
  }, [authReady, session?.user.id, managed]);
  useEffect(() => {
    if (highlightSpokenWords && playing) startWordTracking();
    else {
      stopWordTracking();
      lastWord.current = null;
      setSpoken(null);
    }
    return stopWordTracking;
  }, [highlightSpokenWords, playing, selected?.id, selected?.position.blockIndex]);
  useEffect(() => { setImportErrorMessage(""); }, [panel]);
  useEffect(() => {
    if (!previewBook) return;
    const controller = new AbortController();
    setPreviewExcerpt([]);
    setPreviewLoading(true);
    void fetch(`/api/authors/books/${encodeURIComponent(previewBook.slug)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Preview unavailable");
        return response.json() as Promise<{ book: { document: { blocks: { text: string; isHeading: boolean }[] } } }>;
      })
      .then(({ book }) => setPreviewExcerpt(book.document.blocks.filter((block) => !block.isHeading && block.text.trim())
        .slice(0, 3).map((block) => block.text)))
      .catch(() => { if (!controller.signal.aborted) setPreviewExcerpt([]); })
      .finally(() => { if (!controller.signal.aborted) setPreviewLoading(false); });
    return () => controller.abort();
  }, [previewBook]);
  useEffect(() => {
    if (!previewGutenberg) return;
    const controller = new AbortController();
    setGutenbergPreviewDetails(null);
    setGutenbergPreviewError("");
    setGutenbergPreviewLoading(true);
    void gutenbergDetails(previewGutenberg, controller.signal)
      .then((details) => { if (!controller.signal.aborted) setGutenbergPreviewDetails(details); })
      .catch((error) => { if (!controller.signal.aborted) setGutenbergPreviewError(error instanceof Error ? error.message : "Book details are unavailable."); })
      .finally(() => { if (!controller.signal.aborted) setGutenbergPreviewLoading(false); });
    return () => controller.abort();
  }, [previewGutenberg]);
  const narrationLanguage = selected ? languageForBook(selected) : "en";
  const freeTier = !session || (planReady && !enhanced);
  const freeEnglish = freeTier && narrationLanguage === "en";
  const freeMultilingual = freeTier && narrationLanguage !== "en";
  const narrationVoice = freeEnglish ? isLightVoice(voice) ? voice : "af_heart"
    : freeMultilingual ? isSupertonicVoice(voice) ? voice : "M3"
    : isLightVoice(voice) && voice !== "af_heart" ? "af_heart" : voice === PUBLIC_PARKER_VOICE
      ? catalogVoiceRef(PUBLIC_PARKER_VOICE.slice(7)) : voiceForLanguage(voice, narrationLanguage);
  const narrationVoiceName = isCatalogVoice(narrationVoice)
    ? goldCatalog?.voices.find((item) => catalogVoiceRef(item.id) === narrationVoice)?.name ?? "Phonon voice"
    : isPhononVoice(narrationVoice)
      ? phononCatalog?.voices.find((item) => phononVoiceRef(item.id) === narrationVoice)?.name ?? "Custom voice"
      : freeEnglish ? LIGHT_VOICES.find(([id]) => id === narrationVoice)?.[1] ?? "Heart (free)"
        : voiceDisplayName(narrationVoice) ?? "Choose a voice";
  useEffect(() => {
    if (!settingsRevision) return;
    const resume = resumeAfterSettings.current;
    if (resume) {
      resumeAfterSettings.current = null;
      const book = selectedRef.current;
      if (book?.id === resume.bookId) void playBlock(book, resume.index, resume.offset);
      return;
    }
    const current = currentAudio();
    if (current && wantsPlayback.current) void pregenerate(current.book, current.source.index + 1);
  }, [settingsRevision]);
  const lastPositionSave = useRef(0);

  function libraryChanged() {
    localRevisionRef.current += 1;
    setLocalRevision(localRevisionRef.current);
  }

  useEffect(() => {
    if (managed) { setAuthReady(true); return; }
    const supabase = supabaseClient();
    if (!supabase) { setAuthReady(true); return; }
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      if (isPasswordRecoveryUrl(new URL(window.location.href))) { setSession(null); setAuthReady(true); return; }
      if (_event === "INITIAL_SESSION" && !next) {
        // A canceled OAuth round trip must not consent a later, unrelated sign-in.
        try { sessionStorage.removeItem(GOLD_OFFER_PENDING_KEY); } catch { /* Storage may be unavailable. */ }
      }
      if (next) {
        const authorReturn = takeAuthorReturn();
        if (authorReturn) { window.location.replace(authorReturn); return; }
      }
      setSession((current) => current?.access_token === next?.access_token && current?.user.id === next?.user.id ? current : next);
      setAuthReady(true);
      if (next && _event !== "USER_UPDATED") void linkInstallation(next.access_token).catch(() => undefined);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Preserve a link's code across OAuth or email verification. A code is only
  // claimed later, after the backend validates a signed-in account token.
  useEffect(() => {
    if (managed) return;
    const url = new URL(window.location.href);
    const raw = url.searchParams.get("redeem");
    // Resume a saved code only on a real auth return. Otherwise an abandoned
    // redemption would reopen on every future reader visit.
    const resumable = isAuthCallbackUrl(url) || authReturnPending();
    const code = (raw ?? (resumable ? pendingLicense() : null) ?? "").trim().toUpperCase();
    if (!code) return;
    setRedeemInput(code);
    if (!LICENSE_CODE.test(code)) { setRedeemError("That code is not valid."); setRedeemOpen(true); return; }
    rememberPendingLicense(code);
    setRedeemCode(code);
  }, [managed]);

  useEffect(() => {
    if (isPasswordRecoveryUrl(new URL(window.location.href)) || suppressPromotions) return;
    if (!managed) trackCheckoutReturn(new URL(window.location.href).searchParams.get("checkout"));
    let returning: string | null = null;
    try {
      returning = sessionStorage.getItem(GOLD_OFFER_RETURN_KEY);
      sessionStorage.removeItem(GOLD_OFFER_RETURN_KEY);
    } catch { /* Storage may be unavailable. */ }
    const offer = returning === "true" ? "gold50" : returning || new URL(window.location.href).searchParams.get("offer");
    if (offer === "gold1") {
      setMessage("The $1 first-month offer has ended.");
      return;
    }
    if (offer === "christmas" && !christmasOfferLive(Date.now())) {
      setMessage("The Christmas trial offer has ended.");
      return;
    }
    if (!managed && (offer === "gold50" || offer === "gold25" || offer === "christmas")) {
      if (returning) offerWall.current = resumePaywall("gold_yearly");
      setGoldOfferActive(offer);
    }
  }, [managed, suppressPromotions]);

  useEffect(() => {
    if (!goldOfferActive || !authReady || managed || suppressPromotions || goldOfferStarted.current) return;
    goldOfferStarted.current = true;
    if (!offerWall.current) {
      offerWall.current = newPaywall(goldOfferActive);
      trackPaywall(offerWall.current, "paywall_viewed", "gold_yearly");
      trackPaywall(offerWall.current, goldOfferActive === "christmas" ? "start_trial" : "purchase", "gold_yearly");
    }
    const wall = offerWall.current;
    if (!session) {
      trackPaywall(wall, "sign_in_required", "gold_yearly");
      rememberPaywall(wall, "gold_yearly", "auth");
      if (goldOfferActive === "gold25" || goldOfferActive === "christmas") {
        // The signup may have used email/password, Google or Apple. Let the
        // reader choose the original identity instead of forcing Google OAuth.
        goldOfferStarted.current = false;
        setLoginOpen(true);
        return;
      }
      const supabase = supabaseClient();
      if (!supabase) { trackPaywall(wall, "sign_in_failed"); setGoldOfferError("Sign-in is unavailable. Please try again later."); return; }
      try { sessionStorage.setItem(GOLD_OFFER_RETURN_KEY, goldOfferActive); }
      catch { trackPaywall(wall, "sign_in_failed"); setGoldOfferError("Browser storage is unavailable. Please enable it to use your offer."); return; }
      void supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/reader/audiobooks` },
      }).then(({ error }) => {
        if (error) {
          try { sessionStorage.removeItem(GOLD_OFFER_RETURN_KEY); } catch { /* Storage may be unavailable. */ }
          trackPaywall(wall, "sign_in_failed");
          setGoldOfferError("Google sign-in didn't start. Please try again.");
        }
      }).catch(() => {
        try { sessionStorage.removeItem(GOLD_OFFER_RETURN_KEY); } catch { /* Storage may be unavailable. */ }
        trackPaywall(wall, "sign_in_failed");
        setGoldOfferError("Google sign-in didn't start. Please try again.");
      });
      return;
    }
    try { sessionStorage.removeItem(AUTH_PAYWALL_KEY); } catch { /* Storage may be unavailable. */ }
    void (goldOfferActive === "christmas" ? startChristmasOfferCheckout :
      goldOfferActive === "gold25" ? startSignupOfferCheckout : startGoldOfferCheckout)(session.access_token, wall)
      .then((url) => window.location.assign(url))
      .catch((error) => setGoldOfferError(error instanceof Error && error.message === "gold_offer_expired"
        ? "This offer has ended."
        : error instanceof Error && error.message === "gold_offer_ineligible"
          ? goldOfferActive === "christmas" ? "The Christmas trial is only for first-time Gold subscribers."
            : "This offer is available only to opted-in accounts that have never had Gold."
          : "We couldn't open checkout. Please try again."));
  }, [goldOfferActive, goldOfferAttempt, authReady, managed, session?.access_token, suppressPromotions]);

  function leaveGoldOffer() {
    goldOfferStarted.current = false;
    if (offerWall.current) trackPaywall(offerWall.current, "dismiss");
    offerWall.current = undefined;
    try {
      sessionStorage.removeItem(AUTH_PAYWALL_KEY);
      sessionStorage.removeItem(GOLD_OFFER_RETURN_KEY);
    } catch { /* Storage may be unavailable. */ }
    const url = new URL(window.location.href);
    url.searchParams.delete("offer");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setGoldOfferActive(null);
    setGoldOfferError("");
  }

  // OAuth navigates away; keep the web signup attempt until the account write succeeds.
  useEffect(() => {
    if (managed || !session) return;
    let posting = false;
    const saveOptIn = async () => {
      if (posting) return;
      try {
        const pending = sessionStorage.getItem(GOLD_OFFER_PENDING_KEY);
        if (pending === null) return;
        const startedAt = Number(pending);
        const createdAt = Date.parse(session.user.created_at);
        // Existing accounts (including those first created on iOS or in the extension)
        // can sign in here, but only a new web signup should enter the Brevo list.
        if (!Number.isFinite(startedAt) || startedAt <= 0 || !Number.isFinite(createdAt) || createdAt < startedAt) {
          sessionStorage.removeItem(GOLD_OFFER_PENDING_KEY);
          return;
        }
        posting = true;
        await optInToGoldOffer(session.access_token);
        sessionStorage.removeItem(GOLD_OFFER_PENDING_KEY);
      } catch { /* Retry on focus or the next visit if the backend is unavailable. */ }
      finally { posting = false; }
    };
    void saveOptIn();
    window.addEventListener("focus", saveOptIn);
    return () => window.removeEventListener("focus", saveOptIn);
  }, [managed, session?.user.id, session?.access_token]);

  // Email-offer consent is unrelated to Gold entitlement. A signed-in reader
  // without a confirmed Gold plan should always see the upgrade entry points,
  // even if usage is temporarily unavailable or they opted in to an offer.
  const showUpgradePrompts = SHOW_UPGRADE_PROMPTS && !goldOfferActive && !redeemCode && !managed && !!session && planReady &&
    usageOwner === session.user.id && !enhanced;

  // Resolve membership and today's audiobook usage together.
  useEffect(() => {
    if (!authReady || recoveringPassword) return;
    remainingAudio.current = undefined;
    if (managed || !session) {
      setPlan("free"); setUsage(null); setUsageOwner(null); setBillingSource("stripe"); setPlanReady(true);
      if (managed) return;
    } else setPlanReady(false);
    const owner = session?.user.id ?? null;
    let latest = 0;
    let resolved = false;
    // Re-resolve when the tab regains focus so a Gold purchase linked on another
    // device (for example the iOS app) is reflected without a full reload.
    const resolvePlan = () => {
      const request = ++latest;
      void fetchUsage(session?.access_token ?? null)
        .then((summary) => {
          if (request !== latest) return;
          resolved = true;
          remainingAudio.current = summary.daily_remaining_seconds;
          setPlan(session ? summary.plan : "free");
          setUsage(summary);
          setUsageOwner(owner);
          setBillingSource(summary.billing_source ?? "stripe");
        })
        .catch(() => {
          if (request === latest && !resolved) { setPlan("free"); setUsage(null); setUsageOwner(owner); }
        })
        .finally(() => { if (request === latest) setPlanReady(true); });
    };
    refreshUsage.current = resolvePlan;
    resolvePlan();
    const refreshOnReturn = () => { if (document.visibilityState === "visible") resolvePlan(); };
    document.addEventListener("visibilitychange", refreshOnReturn);
    window.addEventListener("focus", refreshOnReturn);
    return () => {
      latest++;
      refreshUsage.current = () => {};
      document.removeEventListener("visibilitychange", refreshOnReturn);
      window.removeEventListener("focus", refreshOnReturn);
    };
  }, [managed, session, authReady, recoveringPassword]);

  const claimLicense = useCallback(async (code: string, current: Session) => {
    setRedeemBusy(true);
    setRedeemError("");
    try {
      await redeemLicense(current.access_token, code);
      // The successful claim is the source of truth even if the usage refresh
      // is temporarily unavailable. Reloading later will resolve the same Gold grant.
      setPlan("gold_yearly");
      setBillingSource("license");
      setUsageOwner(current.user.id);
      setPlanReady(true);
      setUpgradeWall(null);
      setLoginOpen(false);
      clearPendingLicense();
      setRedeemCode("");
      setRedeemInput("");
      setRedeemOpen(false);
      setMessage("FreeReader Gold is active.");
      try {
        const summary = await fetchUsage(current.access_token);
        setUsage(summary);
        setPlan(summary.plan);
        setBillingSource(summary.billing_source ?? "license");
      } catch { setUsage(null); }
    } catch (cause) {
      setRedeemError(cause instanceof Error ? cause.message : "Could not redeem the code.");
      setRedeemOpen(true);
    } finally { setRedeemBusy(false); }
  }, []);

  useEffect(() => {
    if (!redeemCode || managed || !authReady) return;
    if (!session) { setLoginOpen(true); return; }
    if (!planReady || usageOwner !== session.user.id) return;
    if (enhanced) {
      clearPendingLicense();
      setRedeemCode("");
      setMessage("This account already has Gold. The code was not used.");
      return;
    }
    const key = `${session.user.id}:${redeemCode}`;
    if (redeemAttempt.current === key) return;
    redeemAttempt.current = key;
    setRedeemOpen(true);
    void claimLicense(redeemCode, session);
  }, [redeemCode, managed, authReady, session, planReady, usageOwner, enhanced, claimLicense]);

  useEffect(() => {
    if (!showUpgradePrompts || !session || suppressPromotions || resumingCheckout.current) return;
    let queued: string | null = null;
    try { queued = sessionStorage.getItem("freereaderUpgradePlan"); } catch { /* unavailable */ }
    if (isEnhancedPlan(queued)) return;
    const key = `freereader-first-login-gold:${session.user.id}`;
    try {
      const freeLogin = Number(sessionStorage.getItem(FREE_LISTENING_LOGIN));
      sessionStorage.removeItem(FREE_LISTENING_LOGIN);
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, "shown");
      // This reader just chose the free option on the Gold dialog.
      if (Date.now() - freeLogin < 600_000) return;
    } catch { /* A private session can still dismiss the modal. */ }
    setLoginOpen(false);
    openUpgrade("first_login");
  }, [showUpgradePrompts, session?.user.id, suppressPromotions]);

  // The server catalog is shared with iOS; fetch it whenever the voice picker
  // opens so a voice created on another device appears here automatically.
  useEffect(() => {
    if ((panel !== "voice" && panel !== "voicePicker" && panel !== "readingSettings") || !session || managed) { setPhononCatalog(null); return; }
    let active = true;
    void currentSessionAccessToken().then((token) => token ? listPhononVoices(token) : null)
      .then((catalog) => { if (active) setPhononCatalog(catalog); })
      .catch(() => { if (active) setPhononCatalog(null); });
    return () => { active = false; };
  }, [panel, session?.user.id, managed]);

  useEffect(() => {
    if (panel !== "voice" && panel !== "voicePicker" && panel !== "readingSettings") return;
    let active = true;
    setGoldCatalogError(false);
    void listPhononCatalog().then((catalog) => { if (active) setGoldCatalog(catalog); })
      .catch(() => { if (active) setGoldCatalogError(true); });
    return () => { active = false; };
  }, [panel, narrationLanguage]);

  // Like iOS, fall back to a built-in voice if a clone was removed on another
  // device or the account can no longer use it.
  useEffect(() => {
    if (!phononCatalog) return;
    const preferred = preferencesRef.current.defaultVoices.en;
    const chosen = isPhononVoice(voice) ? voice : preferred;
    if (chosen && isPhononVoice(chosen) && chosen !== PUBLIC_PARKER_VOICE && (!phononCatalog.can_clone ||
      !phononCatalog.voices.some((item) => item.id === chosen.slice(7) && item.status === "active"))) {
      changeDefaultVoice("en", "af_heart");
    }
  }, [phononCatalog, voice]);

  // Continue Gold checkout after the OAuth round trip started from the upgrade notice.
  useEffect(() => {
    if (managed || !session || suppressPromotions) return;
    let queued: string | null = null;
    try { queued = sessionStorage.getItem("freereaderUpgradePlan"); } catch { /* unavailable */ }
    const url = new URL(window.location.href);
    if (!queued) queued = url.searchParams.get("upgrade");
    if (!isEnhancedPlan(queued)) return;
    try { sessionStorage.removeItem("freereaderUpgradePlan"); } catch { /* unavailable */ }
    if (url.searchParams.has("upgrade")) {
      url.searchParams.delete("upgrade");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    const interval = queued === ENHANCED_PLANS.monthly ? "monthly" : "yearly";
    const wall = resumePaywall(queued);
    resumingCheckout.current = true;
    void startCheckout(session.access_token, queued, wall)
      .then((url) => window.location.assign(url))
      .catch(() => {
        resumingCheckout.current = false;
        setUpgradeInterval(interval);
        setUpgradeError("Couldn't open checkout. Please try again.");
        openUpgrade("checkout_retry");
      });
  }, [managed, session, suppressPromotions]);

  useEffect(() => {
    if (managed || !authReady || session || suppressPromotions) return;
    let queued: string | null = null;
    try { queued = sessionStorage.getItem("freereaderUpgradePlan"); } catch { /* unavailable */ }
    if (!isEnhancedPlan(queued)) return;
    try { sessionStorage.removeItem("freereaderUpgradePlan"); } catch { /* unavailable */ }
    const wall = resumePaywall(queued);
    if (wall) trackPaywall(wall, "sign_in_failed", queued);
    setUpgradeInterval(queued === ENHANCED_PLANS.monthly ? "monthly" : "yearly");
    setUpgradeError("Sign-in didn't finish. Sign in and try again.");
    openUpgrade("checkout_retry");
  }, [managed, authReady, session, suppressPromotions]);

  useEffect(() => {
    setCloudSyncCompleted(false);
  }, [session?.user.id]);

  useEffect(() => {
    if (managed || !libraryLoaded || !session || !enhanced || usageOwner !== session.user.id) return;
    let cancelled = false;
    const sync = async () => {
      if (cancelled) return;
      if (syncRunning.current) { window.setTimeout(() => void sync(), 1_000); return; }
      syncRunning.current = true;
      const revision = localRevisionRef.current;
      try {
        const [storedBooks, storedFolders] = await Promise.all([listBooks(), listFolders()]);
        const result = await synchronizeLibrary(session.access_token, session.user.id, storedBooks, storedFolders,
          localRevision ? selectedRef.current?.id : undefined);
        if (!cancelled) {
          if (revision === localRevisionRef.current) {
            setBooks(result.books);
            setFolders(result.folders);
            const current = selectedRef.current;
            const updated = result.books.find((book) => book.id === current?.id);
            if (updated && !wantsPlayback.current) {
              selectedRef.current = updated;
              setSelected(updated);
            }
          } else setLocalRevision(localRevisionRef.current);
        }
      } catch {
        // Keep the local library available if syncing fails.
      } finally {
        syncRunning.current = false;
        if (!cancelled) setCloudSyncCompleted(true);
      }
    };
    const timer = window.setTimeout(() => void sync(), localRevision ? 2_000 : 0);
    const interval = window.setInterval(() => void sync(), 60_000);
    return () => { cancelled = true; clearTimeout(timer); clearInterval(interval); };
  }, [libraryLoaded, session, localRevision, enhanced, usageOwner]);

  useEffect(() => {
    if (managed) { setLmsConnections(null); return; }
    if (!authReady || !session) { setLmsConnections(null); setLmsLoading(false); return; }
    let cancelled = false;
    setLmsLoading(true);
    void fetchLmsConnections(session.access_token)
      .then((response) => { if (!cancelled) { setLmsConnections(response); setLmsError(""); } })
      .catch(() => { /* Status is refreshed on demand; do not show an error before the user acts. */ })
      .finally(() => { if (!cancelled) setLmsLoading(false); });
    return () => { cancelled = true; };
  }, [authReady, session?.access_token, session?.user.id, managed]);

  useEffect(() => {
    if (panel !== "onedrive" || !session || !lmsConnections?.oneDriveClientId) return;
    const clientId = lmsConnections.oneDriveClientId;
    void prepareOneDrive(clientId);
    const connection = lmsConnections.connections.find((item) => item.provider === "onedrive");
    if (!connection || currentOneDriveSession(clientId)) return;
    void restoreOneDriveSession(clientId, connection.accountLabel);
  }, [panel, session?.user.id, lmsConnections?.oneDriveClientId, lmsConnections?.connections]);

  useEffect(() => {
    const active = new AbortController();
    driveSession.current = active;
    lmsAutoSyncDone.current = false;
    driveWork.current = null;
    setLmsBusy(false);
    setDriveImport(null);
    setDriveCompleted(new Set());
    setLmsConnections(null);
    setLmsSyncing(null);
    setLmsError("");
    setLmsNote("");
    return () => active.abort();
  }, [session?.user.id, managed]);

  // Handle the server-side OAuth return once, then let the app-entry sync
  // reconcile new provider files without running in the background.
  useEffect(() => {
    if (managed) return;
    const url = new URL(window.location.href);
    const rawProvider = url.searchParams.get("lms");
    if (rawProvider !== "google_drive") return;
    const status = url.searchParams.get("status") ?? "";
    const reason = url.searchParams.get("reason") ?? "";
    const flow = url.searchParams.get("flow") ?? "";
    const parsedCount = Number(url.searchParams.get("count"));
    const count = Number.isInteger(parsedCount) && parsedCount > 0 ? parsedCount : null;
    for (const key of ["lms", "status", "reason", "flow", "count"]) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    setDriveReturn({ status, reason, flow, count });
  }, [managed]);

  useEffect(() => {
    if (managed || !driveReturn || !authReady) return;
    const info = driveReturn;
    setDriveReturn(null);
    const label = LMS_LABELS.google_drive;
    setPanel("lms");
    if (!session) {
      setLmsNote("");
      setLmsError("Sign in to finish Google Drive setup.");
      return;
    }
    if (info.status === "connected") {
      recordTelemetry("drive_connection_completed", { source: "google_drive" });
      setLmsError("");
      setLmsNote("Google Drive connected.");
      void refreshLmsConnections(session.access_token);
      return;
    }
    if (info.status === "picked") {
      setLmsError("");
      setLmsNote(info.count
        ? `Importing ${info.count} selected Google Drive ${info.count === 1 ? "file" : "files"}…`
        : "Importing selected Google Drive files…");
      lmsAutoSyncDone.current = true;
      void (async () => {
        await refreshLmsConnections(session.access_token);
        await syncLmsNow("google_drive", true, {
          trigger: "picker_return",
          selectedCount: info.count ?? undefined,
        });
      })();
      return;
    }
    const errorCode = driveTelemetryErrorCode(info.reason, "oauth_failed");
    if (info.flow === "pick") {
      recordTelemetry("drive_picker_failed", {
        source: "google_drive",
        error_code: errorCode,
        error_category: driveTelemetryErrorCategory(errorCode, "picker"),
        error_stage: "picker",
      });
    } else {
      recordTelemetry("drive_connection_failed", {
        source: "google_drive",
        error_code: errorCode,
        error_category: driveTelemetryErrorCategory(errorCode, "connection"),
      });
    }
    const messages: Record<string, string> = {
      access_denied: info.flow === "pick" ? "Google Drive file selection was cancelled." : `${label} access was not granted.`,
      account_mismatch: "Use the same Google account you connected to FreeReader.",
      no_files_selected: "No files were selected. Choose files to import.",
      not_connected: "Connect Google Drive first.",
      file_limit_reached: "Too many Google Drive files are selected. Reconnect Google Drive to start over.",
      invalid_instance_url: "Enter a valid Canvas LMS web address, such as https://your-school.instructure.com.",
      provider_not_configured: `${label} isn't configured on this server.`,
      provider_unavailable: `${label} is unavailable right now. Try again.`,
      oauth_failed: info.flow === "pick" ? "Google Drive file selection didn't finish. Try again." : `${label} sign-in didn't finish. Try again.`,
      invalid_state: `${label} sign-in expired. Try again.`,
    };
    setLmsNote("");
    setLmsError(messages[info.reason] ?? `${label} connection failed. Try again.`);
  }, [managed, authReady, session, driveReturn]);

  useEffect(() => {
    if (managed || !authReady || !session || !libraryLoaded || !lmsConnections) return;
    if (usageOwner !== session.user.id || (enhanced && !cloudSyncCompleted)) return;
    const connected = lmsConnections.connections.filter(watchesCloudFiles);
    let cancelled = false;
    const sync = async (trigger: "app_entry" | "automatic") => {
      for (const connection of connected) {
        if (cancelled || driveWork.current) return;
        try { await syncLmsNow(connection.provider, false, { trigger }); }
        catch { /* A failed connection should not stop the next provider. */ }
      }
    };
    if (!lmsAutoSyncDone.current) {
      lmsAutoSyncDone.current = true;
      void sync("app_entry");
    }
    if (!connected.length) return;
    const poll = () => {
      if (!document.hidden && !lmsBusy && !syncRunning.current) void sync("automatic");
    };
    const interval = window.setInterval(poll, 60_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [managed, authReady, session?.user.id, session?.access_token, libraryLoaded, lmsConnections, lmsBusy,
    enhanced, cloudSyncCompleted, usageOwner]);

  async function refreshLmsConnections(token = session?.access_token) {
    if (managed || !token) { setLmsConnections(null); return; }
    const signal = driveSession.current?.signal;
    setLmsLoading(true);
    try {
      const response = await fetchLmsConnections(token);
      if (!signal?.aborted) setLmsConnections(response);
    } catch {
      /* Keep any previous state; explicit actions surface their own errors. */
    } finally {
      if (!signal?.aborted) setLmsLoading(false);
    }
  }

  async function syncLmsNow(
    provider: LmsProvider,
    manual: boolean,
    selection?: { file?: LmsFile; trigger?: DriveSyncTrigger; selectedCount?: number },
  ) {
    if (managed || !session || driveWork.current) return;
    const signal = driveSession.current?.signal;
    if (!signal || signal.aborted) return;
    const trigger = selection?.trigger ?? (manual ? "manual" : "automatic");
    const isDrive = provider === "google_drive";
    const isCloud = provider === "google_drive" || provider === "dropbox" || provider === "onedrive";
    const arrivals: string[] = [];
    const started = Date.now();
    let finish!: () => void;
    driveWork.current = new Promise<void>((resolve) => { finish = resolve; });
    if (manual) setLmsSyncing(provider);
    const label = LMS_LABELS[provider];
    if (manual) {
      setLmsError("");
      setLmsNote(`Syncing ${label}…`);
      setMessage(`Checking ${label} for files…`);
    }
    if (isCloud && trigger !== "automatic") {
      recordTelemetry("import_started", {
        source: provider,
        sync_trigger: trigger,
        ...(selection?.selectedCount != null ? { selected_count: selection.selectedCount } : {}),
      });
    }
    try {
      const result = await syncLmsProvider(session.access_token, session.user.id, provider, {
        signal, selectedFile: selection?.file, isOpen: (id) => selectedRef.current?.id === id,
        onProgress: (progress) => {
          if (manual && progress.phase === "download" && progress.total > 0) {
            setMessage(`Importing ${label} file ${progress.index} of ${progress.total}: ${progress.name ?? "document"}…`);
          }
        },
        onFile: (event) => {
          if (!isCloud) return;
          if (event.kind === "failed") {
            const code = driveTelemetryErrorCode(event.errorCode ?? "parse_failed", "parse_failed");
            const type = event.file ? fileTypeHint(event.file.name, event.file.mimeType) : "unknown";
            recordTelemetry("import_failed", {
              source: provider,
              ...(type !== "unknown" ? { file_type: type } : {}),
              error_code: code,
              error_category: driveTelemetryErrorCategory(code),
              error_stage: event.errorStage ?? "conversion",
              duration_seconds: Math.min(Math.max(0, event.durationSeconds), 604800),
            });
            return;
          }
          if (!event.book) return;
          // Explicit picks already have import feedback. Notify only when sync
          // discovers a new document, never for edits or failed downloads.
          if (event.kind === "imported" && trigger !== "selection" && trigger !== "picker_return") {
            arrivals.push(event.book.id);
          }
          const properties = {
            ...documentProperties(event.book),
            source: provider,
            duration_seconds: Math.min(Math.max(0, event.durationSeconds), 604800),
          };
          if (event.kind === "updated") recordTelemetry("drive_file_updated", properties);
          else recordTelemetry("import_completed", properties);
        },
      });
      signal.throwIfAborted();
      if (result.imported || result.updated || result.newFolders) {
        const stored = await listReaderLibrary(session.user.id);
        signal.throwIfAborted();
        setBooks(stored.books);
        setFolders(stored.folders);
        notifications.imported(arrivals);
        libraryChanged();
      }
      if (manual) {
        const additions: string[] = [];
        if (result.imported) additions.push(`${result.imported} new ${result.imported === 1 ? "file" : "files"}`);
        if (result.updated) additions.push(`${result.updated} updated ${result.updated === 1 ? "item" : "items"}`);
        if (result.failed) additions.push(`${result.failed} failed`);
        if (result.providerSkipped) additions.push(`${result.providerSkipped} unsupported skipped`);
        const summary = additions.length ? `${label}: ${additions.join(", ")}.` : `${label}: no new files.`;
        setMessage(summary);
        setLmsNote(summary);
        setLmsError(result.failed && !isDrive
          ? lmsImportErrorMessage(provider, [...new Set(result.failures.values())][0] ?? "import_failed")
          : "");
      }
      if (isCloud) {
        const changed = result.imported + result.updated + result.failed > 0;
        if (changed || trigger === "manual" || trigger === "picker_return") {
          recordTelemetry("drive_sync_completed", {
            source: provider,
            sync_trigger: trigger,
            imported_count: result.imported,
            updated_count: result.updated,
            skipped_count: result.skipped,
            failed_count: result.failed,
            provider_skipped_count: result.providerSkipped,
            duration_seconds: Math.min(Math.max(0, (Date.now() - started) / 1000), 604800),
          });
        }
      }
      return result;
    } catch (error) {
      if (signal.aborted) return;
      const code = error instanceof LmsError ? error.code : "";
      if (isCloud) {
        const safeCode = driveTelemetryErrorCode(code, "sync_failed");
        recordTelemetry("drive_sync_failed", {
          source: provider,
          sync_trigger: trigger,
          error_code: safeCode,
          error_category: driveTelemetryErrorCategory(safeCode),
          duration_seconds: Math.min(Math.max(0, (Date.now() - started) / 1000), 604800),
        });
      }
      if (manual) {
        const text = isDrive
          ? code === "reconnect_required"
            ? `Reconnect ${label} to continue syncing.`
            : code === "not_connected" ? `${label} is not connected.`
              : `Couldn't sync ${label} files. Try again.`
          : code && ["reconnect_required", "provider_access_denied", "not_connected", "provider_not_configured", "lms_not_configured"].includes(code)
            ? lmsImportErrorMessage(provider, code)
            : `Couldn't sync ${label} files. Try again.`;
        setMessage(text);
        setLmsNote("");
        setLmsError(text);
      }
      if (error instanceof LmsError && error.code === "reconnect_required") void refreshLmsConnections();
      if (selection) throw error;
    } finally {
      finish();
      if (!signal.aborted) {
        driveWork.current = null;
        setLmsSyncing(null);
      }
    }
  }

  async function connectLms(provider: LmsProvider) {
    if (!session) { setPanel(null); signIn(); return; }
    if (lmsBusy) return;
    const signal = driveSession.current?.signal;
    if (provider === "google_drive") recordTelemetry("drive_connection_started", { source: "google_drive" });
    setLmsBusy(true);
    setLmsError("");
    setLmsNote("");
    try {
      const authUrl = await startLmsAuthorization(session.access_token, provider);
      if (signal?.aborted) return;
      window.location.assign(authUrl);
    } catch (error) {
      if (signal?.aborted) return;
      const code = error instanceof LmsError ? error.code : "";
      const label = LMS_LABELS[provider];
      if (provider === "google_drive") {
        const safeCode = driveTelemetryErrorCode(code, "oauth_failed");
        recordTelemetry("drive_connection_failed", {
          source: "google_drive",
          error_code: safeCode,
          error_category: driveTelemetryErrorCategory(safeCode, "connection"),
        });
      }
      setLmsError(code === "provider_not_configured"
        ? `${label} isn't configured on this server.`
        : code === "lms_not_configured" ? "Google Drive connections aren't configured on this server."
          : `Couldn't open ${label} sign-in. Try again.`);
      setLmsBusy(false);
    }
  }

  async function pickDriveFiles() {
    if (!session) { setPanel(null); signIn(); return; }
    if (lmsBusy) return;
    const signal = driveSession.current?.signal;
    setLmsBusy(true);
    setLmsError("");
    setLmsNote("");
    recordTelemetry("import_picker_opened", { source: "google_drive" });
    try {
      const authUrl = await startLmsDrivePick(session.access_token, signal);
      if (signal?.aborted) return;
      window.location.assign(authUrl);
    } catch (error) {
      if (signal?.aborted) return;
      const code = error instanceof LmsError ? error.code : "";
      const safeCode = driveTelemetryErrorCode(code, "oauth_failed");
      recordTelemetry("drive_picker_failed", {
        source: "google_drive",
        error_code: safeCode,
        error_category: driveTelemetryErrorCategory(safeCode, "picker"),
        error_stage: "picker",
      });
      setLmsError(code === "provider_not_configured" ? "Google Drive isn't configured on this server."
        : code === "not_connected" ? "Connect Google Drive first."
          : code === "picker_unavailable" ? "Reconnect Google Drive to choose files."
            : "Couldn't open Google Drive file picker. Try again.");
      setLmsBusy(false);
    }
  }

  async function addDriveItem(itemId: string, kind: "folder" | "file") {
    const signal = driveSession.current?.signal;
    if (!session || lmsBusy || !signal || signal.aborted) return;
    setLmsBusy(true);
    setDriveImport(itemId);
    setLmsNote("");
    setLmsError("");
    try {
      await driveWork.current;
      signal.throwIfAborted();
      const { file, ...connection } = await setLmsDriveItem(session.access_token, itemId, signal);
      signal.throwIfAborted();
      setLmsConnections((prior) => prior && {
        ...prior,
        connections: [...prior.connections.filter((item) => item.provider !== "google_drive"), connection],
      });
      await driveWork.current;
      signal.throwIfAborted();
      const result = await syncLmsNow("google_drive", false, { file, trigger: "selection" });
      signal.throwIfAborted();
      if (!result) throw new LmsError("sync_failed", 0);
      if (kind === "file" && !result.savedIds.has(itemId)) {
        throw new LmsError(result.failures.get(itemId) ?? "sync_failed", 0);
      }
      if (kind === "folder" && (!result.folderKeys.has(`drive:${itemId}`) || result.failed)) {
        throw new LmsError("partial_import", 0);
      }
      setDriveCompleted((prior) => new Set(prior).add(itemId));
    } catch (error) {
      if (signal.aborted) return;
      const code = error instanceof LmsError ? error.code : "";
      setLmsError(code === "unsupported_file" ? "That Drive file type can't be read in FreeReader."
        : code === "partial_import" ? "Some files couldn’t be imported. Try the folder again."
        : code === "no_readable_text" ? "No readable text found. Scanned PDFs need OCR first."
        : code === "storage_failed" ? "Couldn’t save this document. Check your browser storage."
            : code === "file_too_large" ? "That Drive file is too large."
          : code === "folder_unavailable" ? "That Google Drive item isn't available."
            : code === "folder_import_unavailable" ? "Reconnect Google Drive to import folders."
            : code === "invalid_folder" ? "That Google Drive item can't be imported."
              : code === "reconnect_required" ? "Reconnect Google Drive to continue."
                : "Couldn't add that Google Drive item. Try again.");
    } finally {
      if (!signal.aborted) { setDriveImport(null); setLmsBusy(false); }
    }
  }

  async function disconnectLmsProvider(provider: LmsProvider) {
    const signal = driveSession.current?.signal;
    if (!session || lmsBusy || !signal || signal.aborted) return;
    setLmsBusy(true);
    setLmsError("");
    setLmsNote("");
    try {
      await driveWork.current;
      signal.throwIfAborted();
      await disconnectLms(session.access_token, provider);
      signal.throwIfAborted();
      if (provider === "onedrive") await forgetOneDriveSession();
      setDriveCompleted(new Set());
      setLmsConnections((prior) => prior && {
        ...prior,
        connections: prior.connections.filter((item) => item.provider !== provider),
      });
      if (provider === "google_drive" || provider === "dropbox" || provider === "onedrive") {
        recordTelemetry("drive_disconnected", { source: provider });
      }
      setLmsNote(provider === "dropbox"
        ? "Dropbox selection cleared. Imported files stay in your library."
        : `${LMS_LABELS[provider]} disconnected. Imported files stay in your library.`);
    } catch {
      if (!signal.aborted) setLmsError("Couldn't disconnect this account. Try again.");
    } finally {
      if (!signal.aborted) setLmsBusy(false);
    }
  }

  function openLmsDialog() {
    setLmsError("");
    setLmsNote("");
    setPanel("lms");
    if (session) void refreshLmsConnections(session.access_token);
  }

  function openCloudDialog(provider: "dropbox" | "onedrive") {
    setLmsError("");
    setLmsNote("");
    setDriveCompleted(new Set());
    setPanel(provider);
    if (session) void refreshLmsConnections(session.access_token);
  }

  async function connectOneDriveProvider(accountType: "personal" | "organization") {
    if (!session) { setPanel(null); signIn(); return; }
    if (lmsBusy) return;
    const signal = driveSession.current?.signal;
    const clientId = lmsConnections?.oneDriveClientId;
    if (!clientId) {
      setLmsNote("");
      setLmsError("Microsoft OneDrive isn't configured on this server.");
      return;
    }
    setLmsBusy(true);
    setLmsError("");
    setLmsNote("Connecting Microsoft OneDrive…");
    recordTelemetry("drive_connection_started", { source: "onedrive" });
    try {
      const connected = await connectOneDriveAccount(clientId, accountType);
      if (signal?.aborted) return;
      const connection = await registerOneDriveSession(session.access_token, {
        accountType: connected.session.accountType,
        accountLabel: connected.session.accountLabel,
        accessToken: connected.retrievalToken.accessToken,
        expiresIn: connected.retrievalToken.expiresIn,
      }, signal);
      if (signal?.aborted) return;
      setLmsConnections((prior) => prior && {
        ...prior,
        connections: [...prior.connections.filter((item) => item.provider !== "onedrive"), connection],
      });
      setLmsNote("Microsoft OneDrive connected. Choose files to import.");
      recordTelemetry("drive_connection_completed", { source: "onedrive" });
    } catch (error) {
      if (signal?.aborted) return;
      if (error instanceof CloudImportError && error.code === "cancelled") {
        setLmsNote("Microsoft sign-in was cancelled.");
        setLmsError("");
        return;
      }
      const code = error instanceof CloudImportError ? error.code : error instanceof LmsError ? error.code : "oauth_failed";
      const safeCode = cloudTelemetryCode(code);
      recordTelemetry("drive_connection_failed", {
        source: "onedrive",
        error_code: safeCode,
        error_category: driveTelemetryErrorCategory(safeCode, "connection"),
      });
      setLmsNote("");
      setLmsError(cloudPickerErrorMessage("onedrive", error));
    } finally {
      if (!signal?.aborted) setLmsBusy(false);
    }
  }

  async function pickDropboxFiles() {
    if (!session) { setPanel(null); signIn(); return; }
    if (lmsBusy) return;
    const signal = driveSession.current?.signal;
    const appKey = lmsConnections?.dropboxAppKey;
    if (!appKey) {
      setLmsNote("");
      setLmsError("Dropbox isn't configured on this server.");
      return;
    }
    setLmsBusy(true);
    setLmsError("");
    setLmsNote("");
    recordTelemetry("import_picker_opened", { source: "dropbox" });
    try {
      const api = await loadDropboxChooser(appKey);
      if (signal?.aborted) return;
      const files = await chooseDropboxFiles(api);
      if (signal?.aborted) return;
      if (!files) {
        setLmsNote("Dropbox file selection was cancelled.");
        return;
      }
      const connection = await registerDropboxSelection(session.access_token, files, signal);
      if (signal?.aborted) return;
      setLmsConnections((prior) => prior && {
        ...prior,
        connections: [...prior.connections.filter((item) => item.provider !== "dropbox"), connection],
      });
      setLmsNote(`Importing ${files.length} selected Dropbox ${files.length === 1 ? "file" : "files"}…`);
      const result = await syncLmsNow("dropbox", true, { trigger: "selection", selectedCount: files.length });
      if (result) setDriveCompleted((prior) => new Set([...prior, ...result.savedIds]));
    } catch (error) {
      if (signal?.aborted) return;
      const code = error instanceof CloudImportError ? error.code : error instanceof LmsError ? error.code : "picker_failed";
      const safeCode = cloudTelemetryCode(code);
      recordTelemetry("drive_picker_failed", {
        source: "dropbox",
        error_code: safeCode,
        error_category: driveTelemetryErrorCategory(safeCode, "picker"),
        error_stage: "picker",
      });
      setLmsNote("");
      setLmsError(cloudPickerErrorMessage("dropbox", error));
    } finally {
      if (!signal?.aborted) setLmsBusy(false);
    }
  }

  async function pickOneDriveFiles() {
    if (!session) { setPanel(null); signIn(); return; }
    if (lmsBusy) return;
    const signal = driveSession.current?.signal;
    const clientId = lmsConnections?.oneDriveClientId;
    if (!clientId) {
      setLmsNote("");
      setLmsError("Microsoft OneDrive isn't configured on this server.");
      return;
    }
    setLmsBusy(true);
    setLmsError("");
    setLmsNote("");
    recordTelemetry("import_picker_opened", { source: "onedrive" });
    try {
      const preferredLabel = lmsConnections.connections.find((item) => item.provider === "onedrive")?.accountLabel;
      const active = currentOneDriveSession(clientId);
      const pickerPromise = active ? openOneDrivePicker(active) : null;
      const oneDriveSession = active ?? await restoreOneDriveSession(clientId, preferredLabel);
      if (signal?.aborted) return;
      if (!oneDriveSession) throw new CloudImportError("session_expired", "Your Microsoft session expired. Connect Microsoft OneDrive again.");
      const files = await (pickerPromise ?? openOneDrivePicker(oneDriveSession));
      if (signal?.aborted) return;
      if (!files) {
        setLmsNote("Microsoft OneDrive file selection was cancelled.");
        return;
      }
      const retrieval = await getOneDriveRetrievalToken(clientId);
      if (signal?.aborted) return;
      const connection = await registerOneDriveSelection(session.access_token, {
        items: files,
        accessToken: retrieval.accessToken,
        expiresIn: retrieval.expiresIn,
      }, signal);
      if (signal?.aborted) return;
      setLmsConnections((prior) => prior && {
        ...prior,
        connections: [...prior.connections.filter((item) => item.provider !== "onedrive"), connection],
      });
      setLmsNote(`Importing ${files.length} selected OneDrive ${files.length === 1 ? "file" : "files"}…`);
      const result = await syncLmsNow("onedrive", true, { trigger: "selection", selectedCount: files.length });
      if (result) setDriveCompleted((prior) => new Set([...prior, ...result.savedIds]));
    } catch (error) {
      if (signal?.aborted) return;
      const code = error instanceof CloudImportError ? error.code : error instanceof LmsError ? error.code : "picker_failed";
      const safeCode = cloudTelemetryCode(code);
      recordTelemetry("drive_picker_failed", {
        source: "onedrive",
        error_code: safeCode,
        error_category: driveTelemetryErrorCategory(safeCode, "picker"),
        error_stage: "picker",
      });
      setLmsNote("");
      setLmsError(cloudPickerErrorMessage("onedrive", error));
    } finally {
      if (!signal?.aborted) setLmsBusy(false);
    }
  }

  async function signOut() {
    try { sessionStorage.removeItem(GOLD_OFFER_PENDING_KEY); } catch { /* Storage may be unavailable. */ }
    await forgetOneDriveSession();
    const { error } = await supabaseClient()!.auth.signOut();
    if (error) setMessage("Could not sign out. Try again.");
  }

  function signIn() {
    setLoginError("");
    setLoginOpen(true);
  }

  function closeLogin() {
    setLoginOpen(false);
    if (goldOfferActive === "christmas") leaveGoldOffer();
  }

  async function beginOAuthSignIn(provider: "google" | "apple", freeListening = false) {
    const name = provider === "apple" ? "Apple" : "Google";
    function signInFailure(message: string) {
      if (offerWall.current) trackPaywall(offerWall.current, "sign_in_failed");
      if (freeListening) {
        setUpgradeWall(null);
        setLoginOpen(true);
      }
      setLoginError(message);
      setMessage(message);
    }
    const supabase = supabaseClient();
    if (!supabase) {
      signInFailure(`${name} sign-in is unavailable right now.`);
      return;
    }
    setLoginError("");
    try {
      if (freeListening) {
        sessionStorage.removeItem("freereaderUpgradePlan");
        sessionStorage.removeItem(AUTH_PAYWALL_KEY);
        sessionStorage.removeItem(GOLD_OFFER_PENDING_KEY);
        sessionStorage.setItem(FREE_LISTENING_LOGIN, String(Date.now()));
      } else if (goldOfferActive === "gold25" || goldOfferActive === "christmas") sessionStorage.setItem(GOLD_OFFER_RETURN_KEY, goldOfferActive);
      if (redeemCode) rememberPendingLicense(redeemCode);
      else if (!freeListening && goldOfferActive !== "gold25" && goldOfferActive !== "christmas") sessionStorage.setItem(GOLD_OFFER_PENDING_KEY, String(Date.now()));
      if (signingInForFeeds && guestFeed) {
        sessionStorage.setItem(PENDING_FEED, JSON.stringify({ address: guestFeed, expires: Date.now() + 300_000 }));
      } else sessionStorage.removeItem(PENDING_FEED);
    } catch {
      signInFailure("Browser storage is unavailable. Please enable it to complete sign-in.");
      return;
    }
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/reader/audiobooks${goldOfferActive === "christmas" ? "?offer=christmas" : signingInForFeeds ? "?view=subscriptions" : ""}` },
      });
      if (error) throw error;
    } catch {
      try {
        sessionStorage.removeItem(FREE_LISTENING_LOGIN);
        if (goldOfferActive === "gold25" || goldOfferActive === "christmas") sessionStorage.removeItem(GOLD_OFFER_RETURN_KEY);
        sessionStorage.removeItem(GOLD_OFFER_PENDING_KEY);
      } catch { /* Storage may be unavailable. */ }
      signInFailure(`${name} sign-in didn't start. Try again.`);
    }
  }

  const christmasEligible = christmasLive && !managed && !suppressPromotions && !goldOfferActive && !redeemCode && authReady && planReady &&
    (!session || (usageOwner === session.user.id && plan === "free" && usage?.christmas_trial_eligible === true));
  function claimChristmasTrial() {
    if (upgradeWall) offerWall.current = upgradeWall;
    setUpgradeWall(null);
    setGoldOfferActive("christmas");
  }
  const christmasBanner = christmasEligible && !initialBook && <ChristmasOfferBanner onClaim={claimChristmasTrial} />;
  const accountNotice = showUpgradePrompts && !christmasEligible && !initialBook && !accountNoticeDismissed && (
    <section className={styles.accountNotice} aria-label={`Upgrade to ${ENHANCED_TIER_NAME}`}>
      <div>
        <div className={styles.accountNoticeHeading}><ReaderIcon name="crown" /><strong>Get {ENHANCED_TIER_NAME}</strong></div>
        {usage?.christmas_trial_eligible !== false && <p>Try it free for {ENHANCED_TRIAL_DAYS} days with the yearly plan, then it renews automatically.</p>}
        <ul className={styles.accountNoticeFeatures}>
          {ENHANCED_FEATURES.map((feature) => (
            <li key={feature.title}>
              <span className={styles.accountNoticeStar} aria-hidden="true">✦</span>
              <span><b>{feature.title}</b></span>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.accountNoticeActions}>
        <button type="button" onClick={() => openUpgrade("upgrade_banner")}>See Gold plans <ReaderIcon name="arrow" /></button>
      </div>
      <button type="button" className={styles.accountNoticeDismiss} aria-label="Dismiss upgrade reminder" onClick={() => {
        setAccountNoticeDismissed(true);
        try { localStorage.setItem("freereader-library-reminder-dismissed", "true"); } catch { /* Dismissal still works in memory. */ }
      }}>×</button>
    </section>
  );
  const accountButton = !managed && authReady && !recoveringPassword && <ReaderAccountMenu session={session} plan={plan} billingSource={billingSource}
    usage={usageOwner === (session?.user.id ?? null) ? usage : null}
    showUpgrade={showUpgradePrompts || !session} onSignIn={signIn} onOpen={() => refreshUsage.current()}
    onUpgrade={() => openUpgrade("account_upgrade_button")} onRedeem={() => { setRedeemError(""); setRedeemInput(""); setRedeemOpen(true); }}
    onSignOut={() => void signOut()} />;
  const upgradeFab = showUpgradePrompts && !upgradeOpen && (
    <button type="button" className={styles.upgradeFab} aria-label={`Upgrade to ${ENHANCED_TIER_NAME}`} title={`Upgrade to ${ENHANCED_TIER_NAME}`} onClick={() => openUpgrade("floating_upgrade_button")}>
      <ReaderIcon name="crown" /><span>Upgrade</span>
    </button>
  );
  const upgradeDialog = !managed && !recoveringPassword && upgradeWall && <GoldDialog wall={upgradeWall} session={session} initialInterval={upgradeInterval} initialError={upgradeError}
    onChristmasTrial={christmasEligible ? claimChristmasTrial : undefined} showTrial={usage?.christmas_trial_eligible !== false}
    onFreeSignIn={() => void beginOAuthSignIn("google", true)}
    onClose={dismissUpgrade} />;
  const redeemDialog = redeemOpen && session && <div className={styles.modalBackdrop} onMouseDown={() => !redeemBusy && setRedeemOpen(false)}>
    <form className={`${styles.modal} ${styles.goldModal}`} role="dialog" aria-modal="true" aria-label="Redeem a code"
      onMouseDown={(event) => event.stopPropagation()} onSubmit={(event) => {
        event.preventDefault();
        const code = redeemInput.trim().toUpperCase();
        if (!LICENSE_CODE.test(code)) { setRedeemError("Enter an 8-character code."); return; }
        void claimLicense(code, session);
      }}>
      <h2>Redeem a code</h2>
      <label className={styles.fieldLabel}>License code
        <input type="text" autoCapitalize="characters" autoComplete="off" maxLength={8} required value={redeemInput}
          onChange={(event) => setRedeemInput(event.target.value.toUpperCase())} disabled={redeemBusy} />
      </label>
      {redeemError && <p role="alert">{redeemError}</p>}
      <div className={styles.modalActions}>
        <button type="button" disabled={redeemBusy} onClick={() => setRedeemOpen(false)}>Cancel</button>
        <button className={styles.primaryAction} type="submit" disabled={redeemBusy}>{redeemBusy ? "Redeeming…" : "Redeem"}</button>
      </div>
    </form>
  </div>;
  const christmasClaim = goldOfferActive === "christmas";
  const goldOfferDialog = !suppressPromotions && goldOfferActive && (!christmasClaim || session) && <div className={styles.modalBackdrop}>
    <div className={`${styles.modal} ${styles.goldModal}`} role="dialog" aria-modal="true" aria-label={christmasClaim ? "Your Christmas trial" : `Your ${goldOfferActive === "gold25" ? "25" : "50"}% off Gold offer`}>
      <h2>{christmasClaim ? "1 month of FreeReader Gold free" : `${goldOfferActive === "gold25" ? "25" : "50"}% off FreeReader Gold`}</h2>
      <p>{christmasClaim ? "Your trial starts at checkout. The yearly plan renews automatically at $39/year unless you cancel." : "Your subscription starts when you complete Stripe checkout and renews at the discounted rate."}</p>
      {goldOfferError ? <>
        <p role="alert">{goldOfferError}</p>
        <button className={styles.primaryAction} type="button" onClick={() => {
          goldOfferStarted.current = false;
          if (offerWall.current) trackPaywall(offerWall.current, christmasClaim ? "start_trial" : "purchase", "gold_yearly");
          setGoldOfferError("");
          setGoldOfferAttempt((attempt) => attempt + 1);
        }}>Try again</button>
      </> : <p role="status">{session ? "Opening checkout…" : goldOfferActive === "gold25" ? "Sign in with your FreeReader account to claim this offer." : "Signing you in…"}</p>}
      <button className={styles.goldOfferDismiss} type="button" onClick={leaveGoldOffer}>Back to library</button>
    </div>
  </div>;
  const loginDialog = !recoveringPassword && loginOpen && !session && <div className={styles.modalBackdrop} onMouseDown={closeLogin}>
    <div className={`${styles.modal} ${styles.goldModal}`} role="dialog" aria-modal="true" aria-label={signingInForFeeds ? "Sign in to follow feeds" : "Sign in to generate audio"} onMouseDown={(event) => event.stopPropagation()}>
      <button className={styles.goldClose} type="button" aria-label="Close" onClick={closeLogin}><ReaderIcon name="close" /></button>
      <h2>{signingInForFeeds ? "Sign in to follow feeds" : christmasClaim ? "Sign in for your Christmas trial" : redeemCode ? "Sign in to redeem your code" : "Sign in for more listening time"}</h2>
      <p>{signingInForFeeds ? "Keep your feeds and unread posts in sync across devices." : christmasClaim ? "First-time Gold subscribers get 1 month free on the yearly plan, then $39/year unless canceled." : "Sign in to generate up to 1 hour of audio each day."}</p>
      {loginError && <p role="alert">{loginError}</p>}
      <div className={styles.oauthButtons}>
        <OAuthButton provider="google" onClick={() => void beginOAuthSignIn("google")}>Continue with Google</OAuthButton>
        <OAuthButton provider="apple" onClick={() => void beginOAuthSignIn("apple")}>Continue with Apple</OAuthButton>
      </div>
      <div className={styles.emailAuthDivider}>or use email</div>
      <EmailAuthForm offer={christmasClaim ? "christmas" : undefined} />
    </div>
  </div>;

  useEffect(() => {
    if (managed) {
      setBooks(initialBook ? [initialBook] : []);
      setLibraryLoaded(true);
      recordTelemetry("document_opened", initialBook ? documentProperties(initialBook) : {});
      return () => {
        playbackEpoch.current += 1; generationEpoch.current += 1; wantsPlayback.current = false;
        audioRef.current?.pause();
        if (selectedRef.current) void saveBook(selectedRef.current).catch(() => undefined);
        if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
        managedAudio.current.clear();
      };
    }
    recordTelemetry("app_launch");
    posthog.capture("app_launched");
    requestPersistentStorage().catch(() => false);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    return () => {
      playbackEpoch.current += 1;
      generationEpoch.current += 1;
      wantsPlayback.current = false;
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (managed || !authReady) return;
    let current = true;
    setPanel((value) => value === "notifications" ? null : value);
    setLibraryLoaded(false);
    setBooks([]); setFolders([]); setActiveFolderId(null); setOrganizingBook(null);
    setFeedFilters(allItems);
    setReturnToSubscriptions(false);
    if (isCloudSourceIdentifier(selectedRef.current?.sourceIdentifier) || selectedRef.current?.sourceIdentifier?.startsWith("feed:")) {
      resetPlayback();
      selectedRef.current = null;
      setSelected(null);
    }
    void listReaderLibrary(session?.user.id)
      .then(({ books: storedBooks, folders: storedFolders }) => {
        if (!current) return;
        setBooks(storedBooks);
        setFolders(storedFolders);
        setLibraryLoaded(true);
      })
      .catch(() => {
        if (!current) return;
        setMessage("Local library storage is unavailable.");
        setLibraryLoaded(true);
      });
    return () => { current = false; };
  }, [authReady, session?.user.id, managed]);

  useEffect(() => {
    const saveBeforeBackground = () => {
      if (document.visibilityState !== "hidden") return;
      const current = currentAudio();
      if (!current) return;
      const positioned = positionBook(current.book, current.source.index, current.audio.currentTime);
      saveBook(positioned).then(libraryChanged).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", saveBeforeBackground);
    return () => document.removeEventListener("visibilitychange", saveBeforeBackground);
  }, []);

  useEffect(() => {
    if (!panel && !organizingBook && !upgradeOpen && !redeemOpen) return;
    const previous = upgradeOpen || redeemOpen ? document.activeElement as HTMLElement | null
      : panel === "subscriptions" && !dialogTrigger.current?.isConnected ? subscriptionsTrigger.current
      : dialogTrigger.current ?? document.activeElement as HTMLElement | null;
    const dialog = upgradeOpen || redeemOpen || signingInForFeeds ? document.querySelector<HTMLElement>(`.${styles.goldModal}`)
      : document.querySelector<HTMLElement>(`.${styles.modal}, .${styles.voicePopover}`);
    if (!dialog) return;
    const controls = () => Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], summary, [tabindex="0"]'))
      .filter((element) => element.getClientRects().length > 0);
    if (!dialog.contains(document.activeElement)) controls()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy && !coverBusy && !redeemBusy && !lmsBusy) {
        if (upgradeOpen) dismissUpgrade();
        else if (redeemOpen) setRedeemOpen(false);
        else if (signingInForFeeds) setLoginOpen(false);
        else { setPanel(panel === "voicePicker" ? "voice" : null); setOrganizingBook(null); }
      }
      if (event.key === "Tab") {
        const items = controls();
        const first = items[0];
        const last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
      if (event.key === "Tab" && !dialog.contains(document.activeElement)) { event.preventDefault(); controls()[0]?.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); if (previous?.isConnected) previous.focus(); };
  }, [panel, organizingBook, busy, coverBusy, previewBook, previewGutenberg, upgradeOpen, redeemOpen, redeemBusy, signingInForFeeds]);

  async function importDocument(file: File, sourceIdentifier?: string, gutenbergId?: string) {
    setBusy(true);
    setImportErrorMessage("");
    setMessage(`Reading ${file.name} locally...`);
    const started = Date.now();
    const source = gutenbergId ? "project_gutenberg" : "file";
    let fileType: ImportFileType = fileTypeHint(file.name, file.type);
    let stage: ImportStage = "conversion";
    try {
      const parsed = await parseFile(file);
      fileType = parsed.format;
      const book = makeBook(parsed, file.name, file.size, sourceIdentifier, activeFolderId ?? undefined);
      stage = "storage";
      if (book.format === "epub" || book.format === "pdf") await saveNativeSource(book.id, file);
      await saveBook(book);
      libraryChanged();
      setBooks((current) => [book, ...current]);
      setLibrarySearch("");
      setPanel(null);
      setMessage(`${book.title} was added to your private library.`);
      recordTelemetry("import_completed", {
        ...documentProperties(book),
        source,
        duration_seconds: (Date.now() - started) / 1000,
      });
      posthog.capture("import_completed", {
        source,
        file_type: book.format,
        file_size_bytes: book.size,
        block_count: book.blocks.length,
        chapter_count: book.chapters.length,
        duration_seconds: (Date.now() - started) / 1000,
      });
      if (gutenbergId) {
        recordTelemetry("gutenberg_import_completed", {
          ...documentProperties(book),
          gutenberg_id: gutenbergId,
          source: "project_gutenberg",
          import_success: 1,
          duration_seconds: (Date.now() - started) / 1000,
        });
      }
      await openBook(book);
    } catch (error) {
      const failure = asImportError(error, stage, fileType);
      setMessage(failure.message);
      const properties = {
        ...importFailureProperties(failure, { source, fileType, stage }),
        file_size_bytes: file.size,
        duration_seconds: (Date.now() - started) / 1000,
      };
      recordTelemetry("import_failed", properties);
      posthog.capture("import_failed", properties);
      posthog.captureException(error instanceof Error ? error : failure, properties);
    } finally {
      setBusy(false);
    }
  }

  async function ensureFeedFolder(folder: LibraryFolder, signal: AbortSignal) {
    signal.throwIfAborted();
    const stored = folders.find((entry) => entry.id === folder.id);
    if (stored && stored.name === folder.name && !stored.parentId && stored.driveOwnerId === folder.driveOwnerId) return;
    const updated = { ...folder, createdAt: stored?.createdAt ?? folder.createdAt, updatedAt: new Date().toISOString() };
    await saveFolder(updated);
    signal.throwIfAborted();
    libraryChanged();
    setFolders((current) => [...current.filter((entry) => entry.id !== updated.id), updated]);
  }

  async function selectFolder(folder: LibraryFolder) {
    const signal = driveSession.current?.signal;
    try {
      if (signal && notifications.feedFolders.has(folder.id)) await ensureFeedFolder(folder, signal);
      setActiveFolderId(folder.id);
      setLibrarySearch("");
    } catch {
      if (!signal?.aborted) setMessage("The folder could not be saved.");
    }
  }

  async function openSubscription(item: Article, source: Source, text: string, signal: AbortSignal) {
    if (!session || !libraryLoaded) throw new Error("Your library is still loading. Try again in a moment.");
    const identifier = `feed:${item.id}`;
    const existing = books.find((book) => book.sourceIdentifier === identifier && book.driveOwnerId === session.user.id);
    const folder = await feedFolder(session.user.id, source);
    await ensureFeedFolder(folder, signal);
    let book: LibraryBook;
    if (existing?.parentId) {
      book = existing;
    } else {
      if (existing) {
        book = { ...existing, parentId: folder.id, updatedAt: new Date().toISOString() };
      } else {
        const parsed = parseSubscriptionText(text, item.title);
        book = makeBook({ ...parsed, author: item.author || source.title }, source.title, new Blob([text]).size, identifier, folder.id);
        book.driveOwnerId = session.user.id;
        book.sourceUrl = item.url ?? undefined;
      }
      await saveBook(book);
      signal.throwIfAborted();
      libraryChanged();
      setBooks((current) => [book, ...current.filter((entry) => entry.id !== book.id)]);
    }
    setActiveFolderId(folder.id);
    setLibrarySearch("");
    await openBook(book);
  }

  async function importUrl(rawUrl = url) {
    if (!rawUrl.trim()) return;
    const source = "url";
    setBusy(true);
    setImportErrorMessage("");
    setMessage("Trying the page directly in your browser...");
    await new Promise((resolve) => setTimeout(resolve, 50));
    const started = Date.now();
    let fileType: ImportFileType = urlFileTypeHint(rawUrl);
    let stage: ImportStage = "direct_fetch";
    try {
      if (isPausedArchiveUrl(rawUrl)) {
        throw new ImportError("Internet Archive imports are temporarily unavailable.", "unsupported", "archive_paused", "validation");
      }
      const { parsed, sourceUrl } = await parseWebLink(rawUrl);
      fileType = parsed.format;
      const snapshot = new Blob([parsed.blocks.map((block) => block.text).join("\n\n")], { type: "text/plain" });
      const book = makeBook(
        parsed,
        new URL(sourceUrl).hostname,
        snapshot.size,
        sourceUrl,
        activeFolderId ?? undefined,
      );
      stage = "storage";
      await saveBook(book);
      libraryChanged();
      setBooks((current) => [book, ...current]);
      setLibrarySearch("");
      setPanel(null);
      setUrl("");
      setMessage(`${book.title} was saved for offline reading.`);
      recordTelemetry("import_completed", {
        ...documentProperties(book),
        source,
        duration_seconds: (Date.now() - started) / 1000,
      });
      posthog.capture("import_completed", {
        file_type: book.format,
        file_size_bytes: book.size,
        block_count: book.blocks.length,
        chapter_count: book.chapters.length,
        source,
        duration_seconds: (Date.now() - started) / 1000,
      });
      await openBook(book);
    } catch (error) {
      const failure = asImportError(error, stage, fileType);
      setMessage(failure.message);
      const properties = {
        ...importFailureProperties(failure, { source, fileType, stage }),
        duration_seconds: (Date.now() - started) / 1000,
      };
      setImportErrorMessage(failure.message);
      recordTelemetry("import_failed", properties);
      posthog.capture("import_failed", properties);
      posthog.captureException(error instanceof Error ? error : failure, properties);
    } finally {
      setBusy(false);
    }
  }

  function firstLineTitle(text: string): string {
    const line = text.split("\n").map((value) => value.trim()).find(Boolean) ?? "";
    const stripped = line.replace(/^#{1,6}\s+/, "").replace(/^[*-]\s+/, "");
    return stripped.length > 0 && stripped.length <= 80 ? stripped : "";
  }

  async function importPastedText() {
    const text = pastedText.trim();
    if (!text) return;
    setBusy(true);
    setImportErrorMessage("");
    setMessage("Preparing your text...");
    await new Promise((resolve) => setTimeout(resolve, 50));
    const started = Date.now();
    const size = new Blob([text]).size;
    let fileType: ImportFileType = "unknown";
    let stage: ImportStage = "conversion";
    try {
      const givenTitle = pastedTitle.trim();
      const parsed = parsePastedText(text, givenTitle || firstLineTitle(text) || "Pasted Text");
      fileType = parsed.format;
      const title = givenTitle || parsed.title || "Pasted Text";
      const book = makeBook({ ...parsed, title }, title, size, undefined, activeFolderId ?? undefined);
      stage = "storage";
      await saveBook(book);
      libraryChanged();
      setBooks((current) => [book, ...current]);
      setLibrarySearch("");
      setPanel(null);
      setPastedText("");
      setPastedTitle("");
      setMessage(`${book.title} was added to your private library.`);
      recordTelemetry("import_completed", {
        ...documentProperties(book),
        source: "paste",
        duration_seconds: (Date.now() - started) / 1000,
      });
      posthog.capture("import_completed", {
        file_type: book.format,
        file_size_bytes: book.size,
        block_count: book.blocks.length,
        chapter_count: book.chapters.length,
        source: "paste",
        duration_seconds: (Date.now() - started) / 1000,
      });
      await openBook(book);
    } catch (error) {
      const failure = asImportError(error, stage, fileType);
      setMessage(failure.message);
      const properties = {
        ...importFailureProperties(failure, { source: "paste", fileType, stage }),
        file_size_bytes: size,
        duration_seconds: (Date.now() - started) / 1000,
      };
      setImportErrorMessage(failure.message);
      recordTelemetry("import_failed", properties);
      posthog.capture("import_failed", properties);
      posthog.captureException(error instanceof Error ? error : failure, properties);
    } finally {
      setBusy(false);
    }
  }

  async function searchGutenberg(search = query, bookshelfId = category) {
    if (bookshelfId === "indie") {
      setGutenberg([]);
      return;
    }
    setBusy(true);
    setMessage("Loading Project Gutenberg directly...");
    if (search.trim()) {
      recordTelemetry("gutenberg_search", { query_length: search.trim().length });
      posthog.capture("gutenberg_search", { query_length: search.trim().length });
    }
    try {
      setGutenberg(await browseGutenberg(search, search.trim() ? undefined : bookshelfId));
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Project Gutenberg could not be reached.");
    } finally {
      setBusy(false);
    }
  }

  async function importGutenberg(book: GutenbergBook) {
    recordTelemetry("gutenberg_book_selected", { gutenberg_id: book.id });
    setBusy(true);
    setImportingBookId(book.id);
    setMessage(`Downloading ${book.title} directly from Project Gutenberg...`);
    const started = Date.now();
    recordTelemetry("gutenberg_download_started", { gutenberg_id: book.id });
    try {
      const file = await downloadGutenbergBook(book);
      recordTelemetry("gutenberg_download_completed", {
        gutenberg_id: book.id,
        file_size_bytes: file.size,
        duration_seconds: (Date.now() - started) / 1000,
      });
      posthog.capture("gutenberg_book_imported", {
        gutenberg_id: book.id,
        file_size_bytes: file.size,
        duration_seconds: (Date.now() - started) / 1000,
      });
      await importDocument(file, `gutenberg:${book.id}`, book.id);
    } catch (error) {
      recordTelemetry("gutenberg_download_failed", {
        gutenberg_id: book.id,
        error_category: failureCategory(error),
        duration_seconds: (Date.now() - started) / 1000,
      });
      posthog.captureException(error instanceof Error ? error : new Error(String(error)));
      setMessage(error instanceof Error ? error.message : "The Gutenberg book could not be imported.");
      setBusy(false);
    } finally {
      setImportingBookId(null);
    }
  }

  function updateBook(book: LibraryBook) {
    selectedRef.current = book;
    setSelected(book);
    setBooks((current) => current.map((value) => value.id === book.id ? book : value));
    saveBook(book).then(libraryChanged).catch(() => setMessage("Reading position could not be saved."));
  }

  function changeReadingView(view: ReadingView, updateDefault = true) {
    setReadingView(view);
    if (updateDefault && preferencesRef.current.defaultView !== view) {
      changePreferences((current) => ({ ...current, defaultView: view }));
    }
    if (selected) {
      try { localStorage.setItem(`freereader-view:${selected.id}`, view); } catch { /* The view still changes in memory. */ }
    }
  }

  async function attachNativeSource(file: File) {
    const book = selectedRef.current;
    if (!book) return;
    setAttachingSource(true);
    setSourceError("");
    try {
      const parsed = await parseFile(file);
      const body = (blocks: ParsedBook["blocks"]) => blocks.filter((block) => !block.isHeading).map((block) => block.text).join(" ").replace(/\s+/g, " ").trim();
      const matchingText = book.format === "pdf"
        ? parsed.pdfOriginalTextHash === (book.pdfOriginalTextHash ?? await pdfTextFingerprint(book.blocks.map((block) => block.text)))
        : body(parsed.blocks) === body(book.blocks);
      if (parsed.format !== book.format || !matchingText) {
        throw new Error("Choose the original file for this book. Its text must match the saved reading copy.");
      }
      await saveNativeSource(book.id, file);
      if (selectedRef.current?.id !== book.id) return;
      if (book.format === "pdf" && book.pdfNarrationRevision !== PDF_NARRATION_REVISION) {
        const current = selectedRef.current;
        resetPlayback();
        updateBook(refreshPdfNarration(current, parsed));
      }
      nativeSourceRef.current = { bookId: book.id, source: file };
      setNativeSource(nativeSourceRef.current);
      changeReadingView("native", false);
    } catch (error) {
      setSourceError(error instanceof Error ? error.message : "The original file could not be saved.");
    } finally {
      setAttachingSource(false);
    }
  }

  function positionBook(book: LibraryBook, blockIndex: number, offsetSeconds = 0): LibraryBook {
    const now = new Date().toISOString();
    return {
      ...book,
      position: { ...book.position, blockIndex, offsetSeconds, speed: 1, updatedAt: now },
    };
  }

  function readingPassages(book: LibraryBook) {
    return prepareReading(book, managed ? [] : preferencesRef.current.pronunciations, languageForBook(book));
  }

  function invalidateReadingAudio() {
    const book = selectedRef.current;
    const resume = wantsPlayback.current;
    resetPlayback();
    cancelNarration();
    pendingAudio.current.clear();
    audioPrimed.current = false;
    if (!book) return;
    const updated = positionBook(book, book.position.blockIndex, 0);
    updateBook(updated);
    if (resume) {
      resumeAfterSettings.current = { bookId: updated.id, index: updated.position.blockIndex, offset: 0 };
      setSettingsRevision((revision) => revision + 1);
    }
  }

  function openReadingSettings() {
    const current = currentAudio();
    if (current) updateBook(positionBook(current.book, current.source.index, current.audio.currentTime));
    pausePlayback();
    cancelNarration();
    pendingAudio.current.clear();
    setPanel("readingSettings");
  }

  async function saveReadingSettings(options: ReadingOptions) {
    const book = selectedRef.current;
    if (!book) return;
    const now = new Date().toISOString();
    const updated = { ...book, readingOptions: options, updatedAt: now,
      position: { ...book.position, offsetSeconds: 0, updatedAt: now } };
    await saveBook(updated);
    resetPlayback(); cancelNarration(); pendingAudio.current.clear(); audioPrimed.current = false;
    selectedRef.current = updated; setSelected(updated);
    setBooks((current) => current.map((item) => item.id === updated.id ? updated : item));
    libraryChanged();
    setReadingSelection(null);
    setMessage("Reading Settings saved. Your next playback will use these settings.");
  }

  function captureReadingSelection() {
    if (managed) return;
    const selection = window.getSelection();
    const value = selection?.toString().trim();
    const book = selectedRef.current;
    if (!selection || !value || !book) { setReadingSelection(null); return; }
    const element = selection.anchorNode?.nodeType === 1 ? selection.anchorNode as Element : selection.anchorNode?.parentElement;
    const index = Number(element?.closest("[data-block-index]")?.getAttribute("data-block-index") ?? -1);
    const block = book.blocks[index] ?? book.blocks.find((block) => block.page === book.blocks[book.position.blockIndex]?.page && block.text.includes(value));
    const start = block?.text.indexOf(value) ?? -1;
    setReadingSelection(block && start >= 0 ? { blockIndex: block.index, start, length: value.length } : null);
  }

  async function audioCacheKey(book: LibraryBook, index: number, route: NarrationRoute, readingText = readingPassages(book)[index].text): Promise<string> {
    const language = languageForBook(book);
    const quality = route.model.startsWith("supertonic") ? `${steps}-` : "";
    const chunkRevision = book.chunkingRevision ? `-chunks${book.chunkingRevision}` : "";
    const pdfRevision = book.pdfNarrationRevision ? `-pdf${book.pdfNarrationRevision}` : "";
    // Older Kokoro audio has no timing sidecar; regenerate it once for word cues.
    const wordRevision = language === "en" && route.model.startsWith("kokoro") ? "-words1" : "";
    const qualityTier = "-96k-v2";
    const model = `${TEXT_PIPELINE_REVISION}${chunkRevision}${pdfRevision}${wordRevision}-${route.model}-${language}-${route.voice}-${quality}${speechRate}${qualityTier}`;
    // Exact speech text keeps cached audio/timings coherent with cleanup and pronunciation edits.
    return `${book.id}/${model}/reading2-${await readingTextFingerprint(readingText)}/${index}.${route.provider === "Server" ? "m4a" : "wav"}`;
  }

  async function ensureAudio(book: LibraryBook, index: number, isCurrent: () => boolean): Promise<PreparedAudio> {
    if (managed) {
      if (!isCurrent()) throw new SpeechCancelledError("Narration was cancelled");
      const language = languageForBook(book);
      const selectedVoice = isLightVoice(voice) && voice !== "af_heart" ? "af_heart" : voiceForLanguage(voice, language);
      const key = `${book.id}:${index}:${selectedVoice}:${speechRate}:${language}`;
      const cached = managedAudio.current.get(key);
      if (cached) return { ...cached, cached: true };
      const existing = pendingAudio.current.get(key);
      if (existing) { existing.request.isCurrent = isCurrent; return existing.promise; }
      const request = { isCurrent };
      const promise = managed.generate(book, index, { voice: selectedVoice, language, speed: speechRate }, () => request.isCurrent())
        .then(async (result) => { await saveAudio(key, result.blob, result); return result; })
        .finally(() => pendingAudio.current.delete(key));
      pendingAudio.current.set(key, { promise, request });
      return promise;
    }
    const checkRequest = () => {
      if (!isCurrent()) throw new SpeechCancelledError("Playback position changed");
    };
    checkRequest();
    const language = languageForBook(book);
    const passages = readingPassages(book);
    const text = passages[index].text;
    // Free English uses the light voices; free non-English uses the free
    // Supertonic voices (served by the multilingual worker). Gold keeps the
    // full selection.
    const freeLite = freeTier && language === "en";
    const selectedVoice = freeLite ? isLightVoice(voice) ? voice : "af_heart"
      : freeTier && language !== "en" ? isSupertonicVoice(voice) ? voice : "M3"
        : voiceForLanguage(voice, language);
    const route = await narrationRoute(selectedVoice, language, freeLite);
    checkRequest();
    const key = await audioCacheKey(book, index, route, text);
    const cached = await getAudio(key);
    checkRequest();
    if (cached) {
      return { blob: cached, provider: route.provider, model: route.model, cached: true, duration: 0,
        wordTimings: await getWordTimings(key) };
    }
    const existing = pendingAudio.current.get(key);
    if (existing) {
      // A seek can adopt the chunk currently being prepared by the old look-ahead.
      existing.request.isCurrent = isCurrent;
      try { return await existing.promise; }
      catch (error) {
        // A queued request may have been cancelled just before this caller adopted it.
        if (error instanceof SpeechCancelledError && isCurrent()) return ensureAudio(book, index, isCurrent);
        throw error;
      }
    }
    const block = book.blocks[index];
    const request = { isCurrent };
    const onStatus = (status: string, progress?: number) => {
      if (!request.isCurrent()) return;
      // Only surface real model downloads; generation statuses made the UI flash.
      if (status.startsWith("Downloading voice model")) {
        setMessage(status);
        setTtsProgress(progress !== undefined && progress < 1 ? progress : undefined);
      }
    };

    if (route.provider === "Server") {
      // Batch consecutive passages so runs of short chunks share one backend round trip.
      // Until audio exists, request a single passage so playback can start sooner.
      // Near the daily cap a second passage could prevent the first from fitting.
      const nearLimit = !enhanced && (remainingAudio.current ?? Infinity) < 120;
      const maxBlocks = audioPrimed.current && !nearLimit ? BATCH_MAX_BLOCKS : 1;
      const batch: Array<{ index: number; key: string; text: string; isHeading: boolean }> = [];
      let characters = 0;
      for (let cursor = index; cursor < book.blocks.length && batch.length < maxBlocks; cursor += 1) {
        const candidate = book.blocks[cursor];
        const readingText = passages[cursor].text;
        if (!readingText) continue;
        if (batch.length && characters + readingText.length > BATCH_MAX_CHARS) break;
        const cursorKey = cursor === index ? key : await audioCacheKey(book, cursor, route, readingText);
        if (cursor !== index && pendingAudio.current.has(cursorKey)) break;
        batch.push({ index: cursor, key: cursorKey, text: readingText, isHeading: candidate.isHeading });
        characters += readingText.length;
      }
      const master = synthesizeBatch(
        batch.map((item) => item.text),
        batch.map((item) => item.isHeading),
        selectedVoice, steps, onStatus, speechRate, language, () => request.isCurrent(), "audiobook", enhanced, freeLite,
      ).then(async ({ parts, route: actualRoute }) => {
        if (parts.length !== batch.length) throw new Error("Speech batch size did not match the request.");
        refreshUsage.current();
        audioPrimed.current = true;
        return Promise.all(batch.map(async (item, position) => {
          const part = parts[position];
          // A failed remote request may have completed with a local variant. Cache its real route.
          const partKey = await audioCacheKey(book, item.index, actualRoute, item.text);
          if (part.wordTimings) await saveWordTimings(partKey, part.wordTimings);
          await saveAudio(partKey, part.blob);
          return { blob: part.blob, provider: part.provider, model: actualRoute.model, cached: false,
            duration: part.duration, generationStartedAt: part.generationStartedAt, wordTimings: part.wordTimings };
        }));
      }).finally(() => {
        if (request.isCurrent()) setTtsProgress(undefined);
        for (const item of batch) pendingAudio.current.delete(item.key);
      });
      batch.forEach((item, position) => {
        const derived = master.then((results) => results[position]);
        derived.catch(() => undefined); // Unawaited look-ahead entries must not be unhandled rejections.
        pendingAudio.current.set(item.key, { promise: derived, request });
      });
      return pendingAudio.current.get(key)!.promise;
    }

    const promise = synthesize(text, selectedVoice, steps, onStatus, block.isHeading, speechRate, language,
      () => request.isCurrent(), "audiobook", undefined, enhanced, freeLite).then(async ({ blob, duration, provider, generationStartedAt, wordTimings, route: actualRoute }) => {
      refreshUsage.current();
      // A failed Kokoro request may have completed with Supertonic. Cache its real variant.
      const partKey = await audioCacheKey(book, index, actualRoute, text);
      if (wordTimings) await saveWordTimings(partKey, wordTimings);
      await saveAudio(partKey, blob);
      // Keep timing attached to this chunk so background generation cannot overwrite it.
      return { blob, provider, model: actualRoute.model, cached: false, duration, generationStartedAt, wordTimings };
    }).finally(() => {
      if (request.isCurrent()) setTtsProgress(undefined);
      pendingAudio.current.delete(key);
    });
    pendingAudio.current.set(key, { promise, request });
    return promise;
  }

  async function pregenerate(book: LibraryBook, fromIndex: number) {
    const epoch = ++generationEpoch.current;
    const isCurrent = () => generationEpoch.current === epoch && wantsPlayback.current;
    let bufferedSeconds = 0;
    for (let index = fromIndex; index < Math.min(book.blocks.length, fromIndex + 4); index += 1) {
      if (!isCurrent()) return;
      if (!managed && !readingPassages(book)[index].text) continue;
      try {
        const { blob, duration } = await ensureAudio(book, index, isCurrent);
        if (!isCurrent()) return;
        if (duration > 0) bufferedSeconds += duration;
        else if (blob.type === "audio/wav") {
          const wav = new DataView(await blob.slice(0, 44).arrayBuffer());
          bufferedSeconds += (blob.size - 44) / wav.getUint32(28, true);
        } else {
          bufferedSeconds += book.blocks[index].text.split(/\s+/).length / 2.5 / speechRate;
        }
        if (bufferedSeconds >= 30) return;
      } catch (error) {
        // Let the current passage finish. Only prompt when playback needs more audio.
        if (error instanceof Error && error.message === "daily_audio_limit_reached") refreshUsage.current();
        return;
      }
    }
  }

  function dailyLimitReached() {
    openUpgrade("daily_listening_limit_reached");
    setMessage(session ? "You've used your 1 hour of free audio today. Upgrade for unlimited audio."
      : "You've reached today's 15-minute guest limit. Sign in for 1 hour a day or get unlimited audio with Gold.");
    refreshUsage.current();
  }

  function pausePlayback() {
    playbackEpoch.current += 1;
    generationEpoch.current += 1;
    wantsPlayback.current = false;
    stopWordTracking();
    lastWord.current = null;
    audioRef.current?.pause();
    setPlaying(false);
    setSpoken(null);
    setBusy(false);
    setTtsProgress(undefined);
  }

  function resetPlayback() {
    pausePlayback();
    activeAudio.current = null;
    const audio = audioRef.current;
    if (audio) {
      audio.onloadedmetadata = null;
      if (audio.hasAttribute("src")) {
        audio.removeAttribute("src");
        audio.load();
      }
    }
    if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
    audioUrl.current = null;
    setAudioProgress(0);
  }

  function currentAudio() {
    const audio = audioRef.current;
    const source = activeAudio.current;
    const book = selectedRef.current;
    if (!audio || !source || !book || source.bookId !== book.id || source.index !== book.position.blockIndex
      || audio.currentSrc !== source.url) return;
    return { audio, source, book };
  }

  async function playBlock(book: LibraryBook, index: number, offset = 0, offsetFromEnd = false) {
    const audio = audioRef.current;
    if (!audio || !book.blocks[index]) return;
    const requestedIndex = index;
    if (!managed) {
      const next = nextReadingBlock(readingPassages(book), index, offsetFromEnd ? -1 : 1);
      if (next === undefined) { resetPlayback(); setMessage("No more readable passages with these reading settings. Adjust your skipped text to hear more."); return; }
      index = next;
      if (index !== requestedIndex) offset = 0;
    }
    const requestedAt = performance.now();
    resetPlayback();
    const epoch = playbackEpoch.current;
    const isCurrent = () => playbackEpoch.current === epoch && wantsPlayback.current && audioRef.current === audio;
    wantsPlayback.current = true;
    setPlaying(true);
    // Selection/highlighting and the next playback position change synchronously, before generation.
    const positioned = positionBook(book, index, offsetFromEnd ? 0 : offset);
    updateBook(positioned);
    setBusy(true);
    try {
      const { blob, ...info } = await ensureAudio(book, index, isCurrent);
      if (!isCurrent()) return;
      audioUrl.current = URL.createObjectURL(blob);
      const spokenText = normalizeForSpeech(book.blocks[index].text, book.blocks[index].isHeading, languageForBook(book));
      const source: ActiveAudio = { bookId: book.id, index, url: audioUrl.current,
        words: managed ? matchWordTimings(book.blocks[index].text, spokenText, info.wordTimings)
          : readingWordTimings(readingPassages(book)[index], book.blocks[index].isHeading, languageForBook(book), info.wordTimings) };
      activeAudio.current = source;
      audio.onloadedmetadata = () => {
        if (activeAudio.current !== source || !currentAudio() || audio.readyState < 1) return;
        audio.onloadedmetadata = null;
        audio.currentTime = offsetFromEnd
          ? Math.max(0, audio.duration - offset)
          : Math.min(offset, Math.max(0, audio.duration - 0.05));
      };
      audio.src = source.url;
      audio.playbackRate = 1;
      await audio.play();
      if (!isCurrent()) return;
      updateSpokenWord();
      const playbackStartedAt = performance.timeOrigin + performance.now();
      // Generated audio: actual synthesis start through playback, excluding setup.
      // Cached audio has no synthesis start; retain its request-to-playback latency.
      const timeToFirstPlayableSeconds = Math.max(0,
        (playbackStartedAt - (info.generationStartedAt ?? performance.timeOrigin + requestedAt)) / 1000);
      setPlaying(true);
      // Start/refill from this cursor only after its audio actually starts, even if
      // React has already rendered `playing` while generation was pending.
      void pregenerate(selectedRef.current!, index + 1);
      ttsLog("playback started", { timeToFirstAudioSeconds: (playbackStartedAt - performance.timeOrigin - requestedAt) / 1000,
        generationToPlaybackSeconds: info.cached ? undefined : timeToFirstPlayableSeconds,
        model: info.model, provider: info.provider, cached: info.cached });
      if (!playedBooks.current.has(book.id)) {
        playedBooks.current.add(book.id);
        recordTelemetry("playback_first_started", {
          ...documentSourceProperties(book),
          document_id: book.id,
          block_index: index,
          offset_seconds: offset,
          speed: 1,
        });
        posthog.capture("playback_started", {
          file_type: book.format,
          block_count: book.blocks.length,
          chapter_count: book.chapters.length,
          speed: 1,
        });
      }
      if (!playableBooks.current.has(book.id)) {
        playableBooks.current.add(book.id);
        const language = languageForBook(book);
        const selectedVoice = voiceForLanguage(voice, language);
        const model = info.model;
        recordTelemetry("first_playable_audio", {
          ...documentSourceProperties(book),
          document_id: book.id,
          model,
          ...(info.provider && { engine: info.provider === "Server" ? "server" : `onnxruntime_${info.provider.toLowerCase()}` }),
          language,
          ...(!isKokoroVoice(selectedVoice) && { inference_steps: steps }),
          audio_source: info.cached ? "cache" : "generated",
          time_to_first_playable_seconds: timeToFirstPlayableSeconds,
          spoken_seconds: Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : info.duration,
          cache_bytes: blob.size,
        });
        posthog.capture("first_playable_audio", {
          model,
          ...(info.provider && { engine: info.provider === "Server" ? "server" : `onnxruntime_${info.provider.toLowerCase()}` }),
          language,
          ...(!isKokoroVoice(selectedVoice) && { inference_steps: steps }),
          audio_source: info.cached ? "cache" : "generated",
          time_to_first_playable_seconds: timeToFirstPlayableSeconds,
        });
      }
    } catch (error) {
      if (!isCurrent()) return;
      pausePlayback();
      if (error instanceof Error && error.message === "daily_audio_limit_reached") {
        dailyLimitReached();
      } else if (error instanceof Error && error.message === "sign_in_required") setLoginOpen(true);
      else setMessage(error instanceof Error ? error.message : "Speech generation failed.");
    } finally {
      if (isCurrent()) setBusy(false);
    }
  }

  async function togglePlayback() {
    const book = selectedRef.current;
    if (!book) return;
    if (usesMobileSpeech()) void requestPersistentStorage().catch(() => false);
    const current = currentAudio();
    if (wantsPlayback.current) {
      pausePlayback();
      if (current) {
        const positioned = positionBook(book, current.source.index, current.audio.currentTime);
        updateBook(positioned);
      }
      return;
    }
    if (current && !current.audio.ended) {
      const { audio, source } = current;
      const epoch = ++playbackEpoch.current;
      wantsPlayback.current = true;
      setPlaying(true);
      try {
        await audio.play();
        if (playbackEpoch.current !== epoch || !wantsPlayback.current) return;
        updateSpokenWord();
        void pregenerate(selectedRef.current!, source.index + 1);
      } catch (error) {
        if (playbackEpoch.current !== epoch) return;
        pausePlayback();
        setMessage(error instanceof Error ? error.message : "Audio playback failed.");
      }
      return;
    }
    await playBlock(book, book.position.blockIndex, book.position.offsetSeconds);
  }

  function seek(seconds: number) {
    const current = currentAudio();
    if (!current || !Number.isFinite(current.audio.duration)) return;
    const { audio, book } = current;
    const target = audio.currentTime + seconds;
    if (target > audio.duration && book.position.blockIndex + 1 < book.blocks.length) {
      void playBlock(book, book.position.blockIndex + 1, target - audio.duration);
    } else if (target < 0 && book.position.blockIndex > 0) {
      void playBlock(book, book.position.blockIndex - 1, Math.abs(target), true);
    } else audio.currentTime = Math.max(0, Math.min(audio.duration, target));
  }

  function seekOverall(progress: number) {
    const selected = selectedRef.current;
    if (!selected) return;
    const passages = managed ? selected.blocks.map((block) => ({ text: block.text })) : readingPassages(selected);
    const target = Math.max(0, Math.min(1, progress)) * passages.reduce((total, passage) => total + (passage.text ? passage.text.split(/\s+/).length : 0), 0);
    let wordsBefore = 0;
    const targetBlock = selected.blocks.find((item) => {
      const text = passages[item.index]?.text ?? "";
      const words = text ? text.split(/\s+/).length : 0;
      if (words && wordsBefore + words >= target) return true;
      wordsBefore += words;
      return false;
    }) ?? selected.blocks.at(-1);
    if (!targetBlock) return;
    goToBlock(targetBlock.index);
  }

  function onTimeUpdate() {
    const current = currentAudio();
    if (!current) return;
    const { audio, book, source } = current;
    setAudioProgress(audio.duration ? audio.currentTime / audio.duration : 0);
    updateSpokenWord();
    if (Date.now() - lastPositionSave.current > 15_000) {
      lastPositionSave.current = Date.now();
      const positioned = positionBook(book, source.index, audio.currentTime);
      updateBook(positioned);
    }
  }

  function updateSpokenWord() {
    const current = currentAudio();
    if (!highlightSpokenWords || !current || current.audio.paused || !wantsPlayback.current) return;
    const { audio, book, source } = current;
    const word = wordAtTime(source.words, audio.currentTime);
    if (lastWord.current?.source === source && lastWord.current.start === word?.start) return;
    if (!word && !lastWord.current) return;
    lastWord.current = word ? { source, start: word.start } : null;
    setSpoken(word ? { bookId: book.id, index: source.index, word } : null);
  }

  function stopWordTracking() {
    if (wordFrame.current !== null) cancelAnimationFrame(wordFrame.current);
    wordFrame.current = null;
  }

  function onAudioPaused() {
    stopWordTracking();
    lastWord.current = null;
    setSpoken(null);
  }

  function startWordTracking() {
    if (wordFrame.current !== null || !highlightSpokenWords) return;
    const tick = () => {
      wordFrame.current = null;
      const current = currentAudio();
      if (!current || !wantsPlayback.current || current.audio.paused || !current.source.words.length) return;
      updateSpokenWord();
      wordFrame.current = requestAnimationFrame(tick);
    };
    tick();
  }

  async function onEnded() {
    const current = currentAudio();
    // Browsers can deliver an old ended event after a seek or source replacement.
    if (!current || !wantsPlayback.current || !current.audio.ended) return;
    const next = managed ? current.source.index + 1 : nextReadingBlock(readingPassages(current.book), current.source.index + 1);
    if (next !== undefined && next < current.book.blocks.length) await playBlock(current.book, next);
    else {
      pausePlayback();
      setAudioProgress(1);
      setMessage("You reached the end of this book.");
    }
  }

  function moveChapter(direction: -1 | 1) {
    const selected = selectedRef.current;
    if (!selected) return;
    const chapter = direction > 0
      ? selected.chapters.find((item) => item.startBlockIndex > selected.position.blockIndex)
      : selected.chapters.findLast((item) => item.startBlockIndex < selected.position.blockIndex);
    if (!chapter) return;
    goToBlock(chapter.startBlockIndex);
  }

  function goToBlock(blockIndex: number) {
    const selected = selectedRef.current;
    if (!selected || !selected.blocks[blockIndex]) return;
    setNavigationJump({ bookId: selected.id, index: blockIndex, revision: ++navigationJumpRevision.current });
    if (wantsPlayback.current) void playBlock(selected, blockIndex);
    else {
      resetPlayback();
      const positioned = positionBook(selected, blockIndex);
      updateBook(positioned);
    }
  }

  async function deleteBook(book: LibraryBook) {
    if (!window.confirm(`Remove "${book.title}" from ${session ? "your synced library" : "this browser"}?`)) return;
    if (book.sourceIdentifier?.startsWith("scan:")) {
      try { await deleteScan(book.id); }
      catch { setMessage("Could not remove the scanned PDF from cloud storage. Please retry."); return; }
    }
    await removeBook(book.id);
    libraryChanged();
    setBooks((current) => current.filter((value) => value.id !== book.id));
    setOrganizingBook(null);
    setMessage(`${book.title} was removed from your library.`);
    recordTelemetry("document_deleted", { document_id: book.id });
    posthog.capture("document_deleted", {
      file_type: book.format,
      file_size_bytes: book.size,
    });
  }

  async function openBook(book: LibraryBook) {
    if (book.sourceIdentifier?.startsWith("author-book:")
      && /^\/books\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(book.sourceUrl ?? "")) {
      window.location.assign(book.sourceUrl!);
      return;
    }
    const epoch = ++bookOpenEpoch.current;
    const ownerSignal = book.driveOwnerId ? driveSession.current?.signal : undefined;
    setReturnToSubscriptions(panel === "subscriptions");
    resetPlayback();
    setPanel(null);
    setMessage("");
    audioPrimed.current = false;
    let prepared = book;
    if (book.format === "pdf" && !book.sourceIdentifier?.startsWith("scan:") && book.pdfNarrationRevision !== PDF_NARRATION_REVISION) {
      setBusy(true);
      setMessage("Preparing PDF narration without headers, footers, or footnotes…");
      try {
        const source = await getNativeSource(book.id);
        if (epoch !== bookOpenEpoch.current || ownerSignal?.aborted) return;
        if (source) {
          const parsed = await parseFile(new File([source], book.sourceName, { type: "application/pdf" }));
          prepared = refreshPdfNarration(book, parsed);
        }
      } catch {
        if (epoch === bookOpenEpoch.current) setMessage("PDF narration could not be refreshed. Try opening the book again.");
        return;
      } finally {
        if (epoch === bookOpenEpoch.current) setBusy(false);
      }
    }
    if (epoch !== bookOpenEpoch.current || ownerSignal?.aborted) return;
    setMessage("");
    const language = languageForBook(prepared);
    const rechunked = rechunkPdfBook(prepared, chunkText);
    const ready = rechunked.language ? rechunked : { ...rechunked, language, updatedAt: new Date().toISOString() };
    selectedRef.current = ready;
    setSelected(ready);
    notifications.opened(ready);
    setVoice(voiceForLanguage(preferredVoiceForBook(ready, preferencesRef.current, language) ?? "af_heart", language));
    if (ready !== book) {
      setBooks((current) => current.map((value) => value.id === book.id ? ready : value));
      saveBook(ready).then(libraryChanged).catch(() => undefined);
    }
    recordTelemetry("document_opened", documentProperties(ready));
    posthog.capture("document_opened", {
      file_type: book.format,
      file_size_bytes: book.size,
      block_count: book.blocks.length,
      chapter_count: book.chapters.length,
    });
  }

  function changeNarrationLanguage(language: SpeechLanguage) {
    const selected = selectedRef.current;
    if (!selected) return;
    const nextVoice = voiceForLanguage(preferencesRef.current.defaultVoices[language] ?? selected.suggestedVoice ?? voice, language);
    setVoice(nextVoice);
    updateBook({ ...selected, language, updatedAt: new Date().toISOString() });
    continueAfterSettingsChange();
    posthog.capture("voice_settings_changed", { setting: "language", value: language });
  }

  function changeDefaultVoice(language: SpeechLanguage, value: NarratorVoice) {
    changePreferences((current) => ({ ...current, defaultVoices: { ...current.defaultVoices, [language]: value } }));
    continueAfterSettingsChange();
    posthog.capture("voice_settings_changed", { setting: "voice", value });
  }

  function continueAfterSettingsChange() {
    // Settings changed mid-playback: stop the audio that used the old
    // parameters and immediately regenerate the current passage, then autoplay.
    if (!wantsPlayback.current) return;
    const book = selectedRef.current;
    if (!book) return;
    const current = currentAudio();
    const index = current ? current.source.index : book.position.blockIndex;
    const offset = current ? current.audio.currentTime : book.position.offsetSeconds;
    generationEpoch.current += 1;
    cancelNarration();
    pendingAudio.current.clear();
    resumeAfterSettings.current = { bookId: book.id, index, offset };
    resetPlayback();
    audioPrimed.current = false;
    setSettingsRevision((revision) => revision + 1);
  }

  function commitSpeechRate(rate: number) {
    if (appliedSpeechRate.current === rate) return;
    appliedSpeechRate.current = rate;
    setSpeechRate(rate);
    if (!managed) changePreferences((current) => ({ ...current, speakingSpeed: rate }));
    continueAfterSettingsChange();
    posthog.capture("voice_settings_changed", { setting: "speaking_rate", value: rate });
  }

  function openGutenbergBrowser() {
    recordTelemetry("gutenberg_browse_opened");
    posthog.capture("gutenberg_browse_opened");
    setPanel("gutenberg");
    setPreviewBook(null);
    setPreviewGutenberg(null);
    void fetch("/api/authors/books", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load author books.");
        return response.json() as Promise<{ books: FeaturedBook[] }>;
      })
      .then(({ books }) => setFeaturedBooks(books))
      .catch(() => setFeaturedBooks([]));
    if (category !== "indie" && !gutenberg.length) void searchGutenberg("");
  }

  function addFeaturedBook(book: FeaturedBook) {
    window.location.assign(`/books/${book.slug}`);
  }

  async function createFolder() {
    const name = folderName.trim();
    if (!name) return;
    const now = new Date().toISOString();
    const folder: LibraryFolder = {
      id: crypto.randomUUID(),
      name,
      parentId: activeFolderId ?? undefined,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await saveFolder(folder);
      libraryChanged();
      setFolders((current) => [...current, folder]);
      setFolderName("");
      setPanel(null);
      setMessage(`${folder.name} was created on this device.`);
    } catch {
      setMessage("The folder could not be saved.");
    }
  }

  async function deleteFolderAndContents(folder: LibraryFolder, deleteDocuments: boolean) {
    if (busy) return;
    setBusy(true);
    setFolderDeleteError("");
    try {
      const count = await deleteLibraryFolder(folder, folders, books, deleteDocuments, session?.access_token);
      const { books: storedBooks, folders: storedFolders } = await listReaderLibrary(session?.user.id);
      setBooks(storedBooks);
      setFolders(storedFolders);
      setActiveFolderId(folder.parentId ?? null);
      setPanel(null);
      libraryChanged();
      setMessage(count === 0 ? `${folder.name} was deleted.`
        : deleteDocuments ? `${folder.name} and ${count} ${count === 1 ? "document" : "documents"} were deleted.`
          : `${folder.name} was deleted. ${count} ${count === 1 ? "document was" : "documents were"} returned to My library.`);
    } catch {
      setFolderDeleteError("The folder could not be deleted. Please try again.");
      try {
        const { books: storedBooks, folders: storedFolders } = await listReaderLibrary(session?.user.id);
        setBooks(storedBooks);
        setFolders(storedFolders);
        libraryChanged();
      } catch { /* Keep the dialog open for retry. */ }
    } finally {
      setBusy(false);
    }
  }

  async function moveBookToFolder(book: LibraryBook, parentId?: string) {
    const updated = { ...book, parentId, updatedAt: new Date().toISOString() };
    const feed = parentId ? notifications.feedFolders.get(parentId) : undefined;
    try {
      if (feed && driveSession.current) await ensureFeedFolder(feed.folder, driveSession.current.signal);
      await saveBook(updated);
      libraryChanged();
      setBooks((current) => current.map((value) => value.id === book.id ? updated : value));
      setOrganizingBook(null);
      const destination = feed?.folder.name ?? folders.find((folder) => folder.id === parentId)?.name;
      setMessage(destination
        ? `${book.title} was moved to ${destination}.`
        : `${book.title} was removed from its folder.`);
    } catch {
      setMessage("The book could not be moved.");
    }
  }

  async function updateBookCover(book: LibraryBook, file: File) {
    setCoverBusy(true);
    setCoverError("");
    try {
      const cover = await prepareCoverArt(file);
      const updated = { ...book, cover, updatedAt: new Date().toISOString() };
      await saveBook(updated);
      setBooks((current) => current.map((item) => item.id === book.id ? updated : item));
      setOrganizingBook(updated);
      libraryChanged();
      setMessage(`Cover art updated for ${book.title}.`);
    } catch (error) {
      setCoverError(error instanceof Error ? error.message : "The cover art could not be saved.");
    } finally {
      setCoverBusy(false);
    }
  }

  const activeWord = highlightSpokenWords && playing && selected && spoken?.bookId === selected.id
    && spoken.index === selected.blocks[selected.position.blockIndex]?.index ? spoken.word : undefined;

  const effectiveReadingBackground: ReadingBackground = theme === "dark"
    && preferences.readingBackground === "white" && !preferences.readingBackgroundExplicit ? "dark" : preferences.readingBackground;
  const readingAppearance = { ...preferences, readingBackground: effectiveReadingBackground };
  if (selected) {
    const articleUrl = selected.sourceIdentifier?.startsWith("feed:") && /^https?:\/\//i.test(selected.sourceUrl ?? "")
      ? selected.sourceUrl : undefined;
    const articleLicense = license(articleUrl ?? null);
    const block = selected.blocks[selected.position.blockIndex];
    const chapter = selected.chapters[block?.chapterIndex] ?? selected.chapters[0];
    const bookProgress = readingProgress(selected, audioProgress, managed ? selected.blocks : readingPassages(selected));
    const isModelDownload = message.startsWith("Downloading voice model");
    const modelDownloadSize = isModelDownload ? message.match(/\(([^)]+ MB)\)$/)?.[1] : undefined;
    const supportsNative = selected.format === "epub" || selected.format === "pdf";
    const sourceLoaded = nativeSource?.bookId === selected.id;
    const originalSource = sourceLoaded ? nativeSource.source : null;
    const showNative = supportsNative && readingView === "native";
    const floatingPdfControls = selected.format === "pdf" && !!originalSource;
    return (
      <main className={`${styles.appShell} ${styles.readingShell} ${initialBook && !managed ? styles.embeddedReader : ""} ${fullScreenReading ? styles.fullScreenReading : ""}`}
        data-theme={theme}
        style={fullScreenReading ? { backgroundColor: showNative && selected.format === "pdf" ? (theme === "dark" ? "#0b142b" : "#edf0f5") : READING_BACKGROUNDS[effectiveReadingBackground].background } : undefined}
        data-mobile-reader data-mobile-tools-expanded={mobileToolsExpanded} data-mobile-player-expanded={mobilePlayerExpanded}
        onClickCapture={(event) => { if (!panel) dialogTrigger.current = (event.target as Element).closest("button"); }}>
        <audio ref={audioRef} onTimeUpdate={onTimeUpdate} onSeeked={updateSpokenWord} onPlaying={startWordTracking} onPause={onAudioPaused} onEnded={onEnded} onError={() => {
          if (!currentAudio() || !audioRef.current?.error) return;
          setMessage(audioRef.current.error.message || "Audio playback failed. Tap Listen to retry.");
          resetPlayback();
        }} />
        <div className={styles.readerTop} inert={settingsOpen}>
          <button className={styles.textButton} onClick={() => {
            setFullScreenReading(false);
            resetPlayback();
            if (managed) { if (selectedRef.current) void saveBook(selectedRef.current).catch(() => undefined); managed.exit(); return; }
            if (initialBook) { window.location.assign("/reader/audiobooks"); return; }
            selectedRef.current = null;
            setSelected(null);
            setPanel(returnToSubscriptions ? "subscriptions" : null);
            setMessage("Your reading position has been saved.");
          }}><ReaderIcon name="back" /> {managed?.exitLabel ?? (initialBook ? "Back to library" : returnToSubscriptions ? "Subscriptions" : "Library")}
            {!returnToSubscriptions && notifications.count > 0 && <span className={styles.notificationDot} aria-hidden="true" />}
          </button>
          <div className={styles.readerTitle}><strong>{selected.title}</strong><span>{chapter?.title ?? (articleUrl ? selected.sourceName : "Beginning")}</span></div>
          <div className={styles.readerTools}>
            {managed?.header}
            {selected.chapters.length > 0 && (
              <label className={styles.chapterPicker}>Chapters
                <select
                  aria-label="Choose chapter"
                  value={chapter?.startBlockIndex ?? selected.chapters[0].startBlockIndex}
                  onChange={(event) => goToBlock(Number(event.target.value))}
                >
                  {selected.chapters.map((item) => <option key={item.startBlockIndex} value={item.startBlockIndex}>{item.title}</option>)}
                </select>
              </label>
            )}
            {!managed && <ThemeToggle className={styles.readerThemeToggle} />}
            {accountButton}
          </div>
        </div>
        {christmasBanner}
        {accountNotice}
        <div className={`${styles.readerGrid} ${styles.nativeGrid}`} inert={settingsOpen}>
          <aside className={styles.chapterRail}>
            <div className={styles.chapterBook}><BookCover book={selected} /><strong>{selected.title}</strong>{selected.author && <small>{selected.author}</small>}</div>
            {selected.chapters.length > 0 && <span className={styles.kicker}>Contents</span>}
            {selected.chapters.map((item, index) => (
              <button
                key={`${item.startBlockIndex}-${item.title}`}
                className={index === block?.chapterIndex ? styles.activeChapter : ""}
                aria-current={index === block?.chapterIndex ? "location" : undefined}
                onClick={() => goToBlock(item.startBlockIndex)}
              >{item.title}</button>
            ))}
          </aside>
          <article className={`${styles.readingPane} ${styles.nativePane} ${floatingPdfControls ? styles.pdfPane : ""}`}
            onPointerUp={captureReadingSelection} onKeyUp={captureReadingSelection}
            style={!showNative ? { backgroundColor: READING_BACKGROUNDS[effectiveReadingBackground].background } : undefined}>
            <button type="button" className={styles.mobileToolsToggle} aria-label={mobileToolsExpanded ? "Collapse reading tools" : "Expand reading tools"} aria-expanded={mobileToolsExpanded} aria-controls="reader-reading-tools" onClick={() => setMobileToolsExpanded((expanded) => !expanded)}><ReaderIcon name={mobileToolsExpanded ? "close" : "more"} /></button>
            <div id="reader-reading-tools" className={styles.readingToolbar}>
              {supportsNative ? <div className={styles.viewToggle} role="group" aria-label="Reading view">
                <button aria-pressed={showNative} title="Original" onClick={() => changeReadingView("native")}>Original</button>
                <button aria-pressed={!showNative} title="E-reader" onClick={() => changeReadingView("ereader")}>E-reader</button>
              </div> : <span>Tap a passage to listen from there</span>}
              <div className={styles.readingToolbarActions}>
                <div className={styles.readerSettingsActions} role="group" aria-label="Reading settings">
                  <button type="button" className={styles.readerSettingsButton} aria-label="Font" title="Font settings" aria-expanded={panel === "font"} onClick={() => setPanel(panel ? null : "font")}><span aria-hidden="true">Aa</span></button>
                  <button type="button" className={styles.readerSettingsButton} aria-label="Voice" title="Audio settings" aria-expanded={panel === "voice" || panel === "voicePicker"} onClick={() => setPanel(panel ? null : "voice")}><ReaderIcon name="headphones" /></button>
                  {!managed && <button type="button" className={styles.readerSettingsButton} aria-label="Reading Settings" title="Reading Settings" aria-expanded={panel === "readingSettings"} onClick={openReadingSettings}><ReaderIcon name="settings" /></button>}
                  <button ref={fullScreenTrigger} type="button" className={styles.readerSettingsButton} aria-label="Full screen" title="Full screen" onClick={() => setFullScreenReading(true)}><ReaderIcon name="expand" /></button>
                </div>
                <div className={styles.textSizing} role="group" aria-label={showNative && selected.format === "pdf" ? "PDF zoom" : "Text size"}><button aria-label={showNative && selected.format === "pdf" ? "Zoom out" : "Decrease text size"} disabled={textSize <= 16} onClick={() => changePreferences((current) => ({ ...current, textSize: Math.max(16, current.textSize - 2) }))}>A−</button><button aria-label={showNative && selected.format === "pdf" ? "Zoom in" : "Increase text size"} disabled={textSize >= 28} onClick={() => changePreferences((current) => ({ ...current, textSize: Math.min(28, current.textSize + 2) }))}>A+</button></div>
                {!managed && <div className={styles.mobileSupportActions}>
                  {showUpgradePrompts && <button type="button" className={styles.mobileUpgrade} aria-label={`Upgrade to ${ENHANCED_TIER_NAME}`} title={`Upgrade to ${ENHANCED_TIER_NAME}`} onClick={() => openUpgrade("reader_upgrade_button")}><ReaderIcon name="crown" /></button>}
                  <button type="button" className={styles.mobileSupportButton} aria-label="Contact support" title="Contact support" onClick={(event) => window.dispatchEvent(new CustomEvent("freereader:open-support", { detail: { trigger: event.currentTarget } }))}>?</button>
                </div>}
              </div>
            </div>
            {articleUrl && !fullScreenReading && <div className={styles.articleCredit}>
              <a href={articleUrl} target="_blank" rel="noreferrer">{selected.sourceName} ↗</a>
              {selected.author && selected.author !== selected.sourceName && <span>{selected.author}</span>}
              {articleLicense && <a href={articleLicense} target="_blank" rel="noreferrer">CC BY · reformatted</a>}
            </div>}
            {!managed && readingSelection && <div className={styles.readingSelectionActions}>
              <button type="button" onPointerDown={(event) => event.preventDefault()} onClick={() => {
                const book = selectedRef.current;
                if (!book) return;
                const options = readingOptions(book);
                if (options.exclusions.length >= 200) { setMessage("You can save up to 200 text exclusions per document."); return; }
                pausePlayback();
                void saveReadingSettings({ ...options, exclusions: [...options.exclusions, readingSelection] })
                  .catch(() => setMessage("The selected text could not be skipped. Please try again."));
              }}>Skip selected text during playback</button>
              <button type="button" onClick={() => setReadingSelection(null)}>Cancel</button>
            </div>}
            {showNative ? originalSource
              ? <NativeDocumentReader key={selected.id} book={selected} source={originalSource} textSize={textSize} openDyslexic={openDyslexic} appearance={readingAppearance} spokenWord={activeWord} onNavigate={goToBlock} />
              : <div className={styles.nativeNotice}>
                {!sourceLoaded ? <p role="status">Opening original document…</p> : <>
                  <strong>Open this book in its original layout</strong>
                  <p>Attach the original {selected.format.toUpperCase()} to use Original. Original files stay in this browser; your saved text and listening position are kept.</p>
                  <button onClick={() => nativeFileInput.current?.click()} disabled={attachingSource}>{attachingSource ? "Reading original file…" : "Attach original file"}</button>
                  <input ref={nativeFileInput} hidden type="file" accept={selected.format === "epub" ? ".epub,application/epub+zip" : ".pdf,application/pdf"} aria-label="Attach original file" onChange={(event) => { const file = event.target.files?.[0]; if (file) void attachNativeSource(file); event.target.value = ""; }} />
                  {sourceError && <p role="alert">{sourceError}</p>}
                </>}
              </div>
              : <ContinuousReader key={selected.id} book={selected} textSize={textSize} openDyslexic={openDyslexic} appearance={readingAppearance} spokenWord={activeWord} onNavigate={goToBlock} paper={supportsNative}
                  navigationJump={navigationJump?.bookId === selected.id && navigationJump.index === selected.position.blockIndex ? navigationJump : null} />}
          </article>
        </div>
        {fullScreenReading && <>
          <button type="button" className={styles.fullScreenPlayback}
            aria-label={playing ? "Pause reading" : "Play reading"} title={playing ? "Pause reading" : "Play reading"} onClick={togglePlayback}>
            <ReaderIcon name={playing ? "pause" : "play"} />
          </button>
          <button ref={fullScreenExit} type="button" className={styles.fullScreenExit} aria-label="Exit full screen" title="Exit full screen" onClick={exitFullScreenReading}><ReaderIcon name="shrink" /></button>
        </>}
        {ttsProgress !== undefined && (
          <section className={styles.modelProgress} role="status" aria-live="polite">
            <div>
              <span>{isModelDownload ? `Downloading voice model${modelDownloadSize ? ` (${modelDownloadSize})` : ""}` : "Preparing local speech"}</span>
              <strong>{Math.round(ttsProgress * 100)}%</strong>
            </div>
            <progress value={ttsProgress} max={1} aria-label={message} />
            {!isModelDownload && <p>{message}</p>}
            {isModelDownload && <small>The model and voice are cached in browser storage when available and reused after refresh.</small>}
          </section>
        )}
        <div className={styles.player} inert={settingsOpen}>
          <div className={styles.mobilePlayerBar}>
            <button type="button" className={styles.mobileQuickPlay} aria-label={playing ? "Pause" : "Listen"} onClick={togglePlayback}><ReaderIcon name={playing ? "pause" : "play"} /></button>
            <div className={styles.nowReading}>
              <strong>{selected.title}</strong>
              <span>{progressPercent(bookProgress)} complete</span>
            </div>
            <button type="button" className={styles.mobilePlayerToggle} aria-label={mobilePlayerExpanded ? "Collapse player controls" : "Expand player controls"} aria-expanded={mobilePlayerExpanded} aria-controls="reader-player-details" onClick={() => setMobilePlayerExpanded((expanded) => !expanded)}>Player <ReaderIcon name={mobilePlayerExpanded ? "chevronDown" : "chevronUp"} /></button>
          </div>
          <div id="reader-player-details" className={styles.playerDetails}>
          <div className={styles.progressMeta}><span>{chapter?.title ?? selected.title}</span><strong>{progressPercent(bookProgress)} of book</strong></div>
          <input className={styles.progressSlider} style={{ "--played": `${bookProgress * 100}%` } as CSSProperties} type="range" min="0" max="1" step="0.001" value={bookProgress} onChange={(event) => seekOverall(Number(event.target.value))} aria-label="Book playback progress" />
          <div className={styles.playerRow}>
            <div className={styles.transport}>
              <button className={styles.chapterSkip} onClick={() => moveChapter(-1)} disabled={!selected.chapters.some((item) => item.startBlockIndex < selected.position.blockIndex)} title="Previous chapter" aria-label="Previous chapter"><ReaderIcon name="previous" /></button>
              <button onClick={() => seek(-10)} title="Back 10 seconds"><strong>-10</strong><span>seconds</span></button>
              <button className={styles.playButton} onClick={togglePlayback}><ReaderIcon name={playing ? "pause" : "play"} />{playing ? "Pause" : "Listen"}</button>
              <button onClick={() => seek(10)} title="Forward 10 seconds"><strong>+10</strong><span>seconds</span></button>
              <button className={styles.chapterSkip} onClick={() => moveChapter(1)} disabled={!selected.chapters.some((item) => item.startBlockIndex > selected.position.blockIndex)} title="Next chapter" aria-label="Next chapter"><ReaderIcon name="next" /></button>
            </div>
          </div>
          </div>
          {message && <p className={styles.statusLine} role="status">{message}</p>}
        </div>
        {panel === "voice" && <div className={styles.settingsBackdrop} onMouseDown={(event) => { event.preventDefault(); setPanel(null); }}>
          <div className={styles.voicePopover} role="dialog" aria-modal="true" aria-label="Audio settings" onMouseDown={(event) => event.stopPropagation()}>
            <div className={styles.settingsTitle}><strong>Audio Settings</strong><button type="button" onClick={() => setPanel(null)}>Done</button></div>
            <label className={styles.settingsRow}><span>Language</span>
              <select value={narrationLanguage} onChange={(event) => changeNarrationLanguage(event.target.value as SpeechLanguage)}>
                {SPEECH_LANGUAGES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
              </select>
            </label>
            <div className={styles.settingsRow}><span>Voice</span>
              <button type="button" className={styles.settingsVoiceTrigger} onClick={() => setPanel("voicePicker")}
                aria-label={`Choose voice, currently ${narrationVoiceName}`}>{narrationVoiceName}<span aria-hidden="true">›</span></button>
            </div>
            <div className={styles.speakingRateSetting}>
              <div><label htmlFor="reader-speaking-speed">Speaking speed</label><output htmlFor="reader-speaking-speed">{speechRate.toFixed(1)}×</output></div>
              <input id="reader-speaking-speed" type="range" min="0.5" max="3" step="0.1" value={speechRate}
                onChange={(event) => setSpeechRate(Number(event.target.value))}
                onPointerUp={(event) => commitSpeechRate(Number(event.currentTarget.value))}
                onKeyUp={(event) => commitSpeechRate(Number(event.currentTarget.value))}
                onBlur={(event) => commitSpeechRate(Number(event.currentTarget.value))} />
              <div className={styles.speakingRateBounds}><span>0.5×</span><span>3.0×</span></div>
            </div>
            <small>Speaking speed applies to newly generated passages and becomes your default.</small>
            {!managed && <button type="button" className={styles.settingsVoiceTrigger} onClick={openReadingSettings}>Reading Settings &amp; pronunciations <span aria-hidden="true">›</span></button>}
          </div>
        </div>}
        {panel === "readingSettings" && !managed && <ReadingSettingsPopover book={selected}
          pronunciations={preferences.pronunciations ?? []} voice={narrationVoice}
          language={narrationLanguage} speed={speechRate} enhanced={enhanced} free={freeEnglish}
          onAudioGenerated={() => refreshUsage.current()} onDailyLimit={dailyLimitReached}
          onSave={saveReadingSettings} onBeforePreview={() => { resetPlayback(); cancelNarration(); pendingAudio.current.clear(); }}
          onPronunciations={(pronunciations) => {
            changePreferences((current) => ({ ...current, pronunciations }));
            invalidateReadingAudio();
          }} onClose={() => setPanel(null)} />}
        {panel === "voicePicker" && <VoiceSelectionDialog language={narrationLanguage} selected={narrationVoice} gold={enhanced} suspended={upgradeOpen}
          session={session} clones={phononCatalog} catalog={goldCatalog?.voices ?? null} popularity={goldCatalog?.popularity} catalogError={goldCatalogError}
          onSelect={(selectedVoice) => { changeDefaultVoice(narrationLanguage, selectedVoice); setPanel("voice"); }}
          onClone={() => { pausePlayback(); setPanel("clone"); }}
          onUpgrade={() => openUpgrade("premium_voice_selected")} onClose={() => setPanel("voice")} />}
        {panel === "clone" && <PhononDialog session={session} onClose={() => setPanel("voicePicker")}
          onUpgrade={() => { setPanel("voicePicker"); openUpgrade("voice_cloning_selected"); }} onSignIn={() => { setPanel(null); void signIn(); }}
          onSelect={(selectedVoice) => changeDefaultVoice("en", selectedVoice)}
          onDelete={(id) => {
            const removed = phononVoiceRef(id);
            if (preferencesRef.current.defaultVoices.en === removed || voice === removed) changeDefaultVoice("en", "af_heart");
          }} />}
        {panel === "font" && (
          <div className={styles.settingsBackdrop} onMouseDown={(event) => { event.preventDefault(); setPanel(null); }}>
          <div className={`${styles.voicePopover} ${styles.fontPopover}`} role="dialog" aria-modal="true" aria-label="Font settings" onMouseDown={(event) => event.stopPropagation()}>
            <div className={styles.settingsTitle}><strong>Font Settings</strong><button onClick={() => setPanel(null)}>Done</button></div>
            <label className={`${styles.settingsRow} ${styles.wordHighlightSetting}`}><span>Dyslexia-friendly font</span>
              <input type="checkbox" role="switch" checked={openDyslexic} onChange={(event) => changePreferences((current) => ({ ...current, openDyslexic: event.target.checked }))} />
            </label>
            <label className={`${styles.settingsRow} ${styles.wordHighlightSetting}`}><span>Highlight spoken words</span>
              <input type="checkbox" role="switch" checked={highlightSpokenWords} onChange={(event) => changePreferences((current) => withWordHighlighting(current, narrationLanguage, event.target.checked))} />
            </label>
            <div className={styles.speakingRateSetting}>
              <div><label htmlFor="reader-font-size">Text size</label><output htmlFor="reader-font-size">{textSize}px</output></div>
              <input id="reader-font-size" type="range" min="16" max="28" step="2" value={textSize}
                onChange={(event) => changePreferences((current) => ({ ...current, textSize: Number(event.target.value) }))} />
            </div>
            <div className={styles.speakingRateSetting}>
              <div><label htmlFor="reader-line-spacing">Line spacing</label><output htmlFor="reader-line-spacing">{(preferences.lineSpacing ?? (compactSpacing ? 1.75 : 1.85)).toFixed(2)}×</output></div>
              <input id="reader-line-spacing" type="range" min="1" max="2.5" step="0.05"
                value={preferences.lineSpacing ?? (compactSpacing ? 1.75 : 1.85)}
                onChange={(event) => changePreferences((current) => ({ ...current, lineSpacing: Number(event.target.value) }))} />
              <div className={styles.speakingRateBounds}><span>1.0×</span><span>2.5×</span></div>
            </div>
            <div className={styles.speakingRateSetting}>
              <div><label htmlFor="reader-word-spacing">Word spacing</label><output htmlFor="reader-word-spacing">{preferences.wordSpacing === 0 ? "Normal" : `${preferences.wordSpacing.toFixed(2)}em`}</output></div>
              <input id="reader-word-spacing" type="range" min="0" max="0.3" step="0.01" value={preferences.wordSpacing}
                onChange={(event) => changePreferences((current) => ({ ...current, wordSpacing: Number(event.target.value) }))} />
              <div className={styles.speakingRateBounds}><span>Normal</span><span>0.3em</span></div>
            </div>
            <div className={styles.backgroundPicker} role="group" aria-label="Reading background">
              <strong>Background color &amp; screen tint</strong>
              <div>{(Object.entries(READING_BACKGROUNDS) as [ReadingBackground, typeof READING_BACKGROUNDS[ReadingBackground]][]).map(([key, item]) => (
                <button key={key} type="button" aria-pressed={effectiveReadingBackground === key} onClick={() => changePreferences((current) => ({ ...current, readingBackground: key, readingBackgroundExplicit: true }))}>
                  <span className={styles.backgroundSwatch} style={{ backgroundColor: item.background }} aria-hidden="true" />{item.label}
                </button>
              ))}</div>
            </div>
            <div className={styles.fontPreview} aria-label="Live reading preview" style={{ ...readingColors(effectiveReadingBackground),
              fontFamily: openDyslexic ? '"FreeReader OpenDyslexic", sans-serif' : 'Georgia, "Times New Roman", serif',
              fontSize: textSize * (openDyslexic ? 0.85 : 1), lineHeight: preferences.lineSpacing ?? (compactSpacing ? 1.75 : 1.85),
              wordSpacing: `${preferences.wordSpacing}em` }}>
              <strong>Reading preview</strong><p>A comfortable page makes every word easier to follow. Adjust the spacing and color to find what works for you.</p>
            </div>
            {selected.format === "pdf" && <small>Original PDF pages keep their embedded appearance. Switch to E-reader for spacing and background colors.</small>}
          </div>
          </div>
        )}
        {upgradeFab}
        {upgradeDialog}
        {redeemDialog}
        {goldOfferDialog}
        {loginDialog}
      </main>
    );
  }

  const activeFeed = activeFolderId ? notifications.feedFolders.get(activeFolderId) : undefined;
  const activeFolder = activeFolderId
    ? activeFeed?.folder ?? folders.find((folder) => folder.id === activeFolderId)
    : undefined;
  const folderBooks = activeFolderId
    ? books.filter((book) => book.parentId === activeFolderId)
    : books.filter((book) => !book.parentId);
  const search = librarySearch.trim().toLocaleLowerCase();
  const visibleBooks = (search && !activeFolderId ? books : folderBooks)
    .filter((book) => `${book.title} ${book.author ?? ""}`.toLocaleLowerCase().includes(search))
    .sort((a, b) => librarySort === "title"
      ? a.title.localeCompare(b.title)
      : librarySort === "added"
        ? b.createdAt.localeCompare(a.createdAt)
        : (b.position.updatedAt ?? b.updatedAt).localeCompare(a.position.updatedAt ?? a.updatedAt));
  const paginatedBooks = paginateLibrary(visibleBooks, libraryPage);
  const continueBook = [...books]
    .filter((book) => book.position.blockIndex > 0 || book.position.offsetSeconds > 0)
    .sort((a, b) => (b.position.updatedAt ?? b.updatedAt).localeCompare(a.position.updatedAt ?? a.updatedAt))[0];
  const continueProgress = continueBook && !activeFolderId && !search ? readingProgress(continueBook) : 0;
  const childFolders = folders.filter((folder) => folder.parentId === (activeFolderId ?? undefined));
  const fileCounts = folderFileCounts(books, folders);
  const folderList = orderedFolders([
    ...folders.filter((folder) => !notifications.feedFolders.has(folder.id)),
    ...Array.from(notifications.feedFolders.values(), ({ folder }) => folder),
  ]);
  const parentFolder = activeFolder?.parentId
    ? folders.find((folder) => folder.id === activeFolder.parentId)
    : undefined;
  const deletingFolderContents = panel === "deleteFolder" && activeFolder ? folderContents(activeFolder, folders, books) : undefined;
  const folderDocumentCount = deletingFolderContents?.books.length ?? 0;
  function changeLibraryPage(page: number) {
    pageScrollPending.current = true;
    setLibraryGridHeight(Math.max(libraryGridHeight, libraryGridRef.current?.getBoundingClientRect().height ?? 0));
    setLibraryPage(page);
  }
  return (
    <main className={`${styles.appShell} ${styles.libraryShell}`} data-theme={theme} onClickCapture={(event) => { if (!panel && !organizingBook) dialogTrigger.current = (event.target as Element).closest("button"); }}>
      <div className={styles.libraryFrame} inert={!!panel || !!organizingBook || scanOpen}>
        <aside className={styles.librarySidebar} aria-label="Library sidebar">
          <div className={styles.sidebarBrandRow}>
            <Link href="/" className={styles.libraryBrand} aria-label="FreeReader home">
              <BrandMark />
              <span>FreeReader</span>
            </Link>
          </div>
          <button type="button" className={`${styles.primaryAction} ${styles.addContentButton}`} onClick={() => setPanel("add")}><ReaderIcon name="plus" /> Add content</button>
          <input ref={fileInputRef} hidden type="file" accept={IMPORT_ACCEPT} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void importDocument(file);
          }} />
          <nav className={styles.sidebarNav} aria-label="Library sections">
            <button
              type="button"
              className={styles.sideNavButton}
              aria-current={!activeFolderId && !search ? "page" : undefined}
              onClick={() => { setActiveFolderId(null); setLibrarySearch(""); }}
            >
              <ReaderIcon name="book" />
              <span>All reading</span>
              <span className={styles.navCount} aria-hidden="true">{books.length}</span>
            </button>
          </nav>
          <section className={styles.sidebarFolders} aria-labelledby="folders-heading">
            <div className={styles.sidebarSectionHead}>
              <span id="folders-heading">Folders</span>
              <button type="button" className={styles.newFolderButton} onClick={() => { setFolderName(""); setPanel("folder"); }}><ReaderIcon name="plus" /> New folder</button>
            </div>
            <nav className={styles.folderList} aria-label="Folders">
              {folderList.length ? folderList.map((folder) => (
                <button
                  type="button"
                  key={folder.id}
                  className={styles.folderNavItem}
                  style={{ paddingLeft: `${9 + folderDepth(folder, folders) * 13}px` }}
                  aria-current={activeFolderId === folder.id ? "true" : undefined}
                  onClick={() => void selectFolder(folder)}
                >
                  <ReaderIcon name={notifications.feedFolders.has(folder.id) ? "subscriptions" : "folder"} />
                  <span className={styles.folderName}>{folder.name}</span>
                  {notifications.feedFolders.has(folder.id)
                    ? <span aria-label={`${notifications.feedFolders.get(folder.id)!.source.unread} unread`}>{notifications.feedFolders.get(folder.id)!.source.unread}</span>
                    : <FileCount count={fileCounts.get(folder.id) ?? 0} />}
                </button>
              )) : <p className={styles.folderEmpty}>No folders yet.</p>}
            </nav>
          </section>
          <div className={styles.sidebarFooter}>
            <div className={styles.sidebarAppearance}>
              <span className={styles.appearanceLabel}>Appearance</span>
              <ThemeSwitch theme={theme} onChange={changeTheme} />
            </div>
            <span className={styles.storageBadge}><span className={styles.localDot} />{enhanced ? `${ENHANCED_TIER_NAME} audio on` : "Listening for free"}</span>
            <div className={styles.sidebarActions}>
              {showUpgradePrompts && <button type="button" className={styles.librarySignIn} onClick={() => openUpgrade("library_upgrade_button")}>Get {ENHANCED_TIER_NAME}</button>}
              {authReady && !session && <button type="button" className={styles.librarySignIn} onClick={() => void signIn()}>Sign in</button>}
              {accountButton}
            </div>
          </div>
        </aside>

        <section ref={libraryMainRef} className={styles.libraryMain}>
          {christmasBanner}
          {accountNotice}
          <header className={styles.workspaceHeading}>
            <div>
              <h1>Your library</h1>
              <p>{activeFolder ? folderPath(activeFolder, folders) : "Books, documents, feeds, and saved reading."}</p>
            </div>
            {session && <NotificationButton count={notifications.count} onClick={() => {
              notifications.refresh();
              setPanel("notifications");
            }} />}
          </header>
          {!activeFolderId && !search && continueBook && (
            <section className={styles.continueCard} aria-label="Continue reading">
              <BookCover book={continueBook} />
              <div className={styles.continueInfo}>
                <span className={styles.kicker}><ReaderIcon name="headphones" /> In progress</span>
                <h2>{continueBook.title}</h2>
                <p>{continueBook.chapters[continueBook.blocks[continueBook.position.blockIndex]?.chapterIndex]?.title ?? "Your last position"} · {progressPercent(continueProgress)} complete</p>
                <span className={styles.bookProgress}><i style={{ width: `${continueProgress * 100}%` }} /></span>
              </div>
              <button className={styles.continueAction} onClick={() => openBook(continueBook)}>Continue reading <ReaderIcon name="arrow" /></button>
            </section>
          )}
          <div ref={libraryToolbarRef} className={styles.libraryToolbar}>
            <div className={styles.shelfHeading}>
              <div>
                <h2>{search ? "Search results" : activeFolder?.name ?? "Saved reading"} <span>{visibleBooks.length}</span></h2>
              </div>
              <div className={styles.folderHeadingActions}>
                {activeFeed ? <button type="button" className={styles.updateSubscriptionButton} onClick={() => {
                  setFeedFilters({ ...allItems, source: activeFeed.source.id });
                  setPanel("subscriptions");
                }}>Update subscription</button> : activeFolder && <button type="button" className={styles.deleteFolderButton} onClick={() => { setFolderDeleteError(""); setPanel("deleteFolder"); }}>Delete folder</button>}
              </div>
            </div>
            <div className={styles.filterRow}>
              <label className={styles.librarySearch}><ReaderIcon name="search" /><input type="search" aria-label="Search library" placeholder={activeFolder ? "Search this folder…" : "Search titles or authors…"} value={librarySearch} onChange={(event) => setLibrarySearch(event.target.value)} /></label>
              <label className={styles.sortLabel}>
                <span>Sort by</span><ReaderIcon name="sort" />
                <select aria-label="Sort library" value={librarySort} onChange={(event) => setLibrarySort(event.target.value)}>
                  <option value="recent">Recently read</option>
                  <option value="added">Recently added</option>
                  <option value="title">Title A–Z</option>
                </select>
              </label>
            </div>
          </div>
          {!libraryLoaded ? <p role="status" className={styles.libraryLoading}>Loading your library…</p> : visibleBooks.length ? (
            <div ref={libraryGridRef} className={styles.libraryGrid} aria-label="Local library" style={{ minHeight: libraryGridHeight || undefined }}>
              {paginatedBooks.items.map((book) => {
                const progress = readingProgress(book);
                return (
                  <article key={book.id} className={styles.bookCard}>
                    <button className={styles.bookOpen} onClick={() => openBook(book)}>
                      <BookCover book={book} />
                      <span className={styles.bookInfo}>
                        <strong>{book.title}</strong>
                        {book.author && <span className={styles.bookAuthor}>{book.author}</span>}
                        <span className={styles.bookReadingState}>
                          <span className={styles.bookStatus}>{progress > 0 ? `${progressPercent(progress)} complete` : "Ready to listen"}</span>
                          <span>{libraryTimeRemaining(wordCount(book), progress, book.position.speed)}</span>
                        </span>
                        <span className={styles.bookProgress}><i style={{ width: `${progress * 100}%` }} /></span>
                      </span>
                    </button>
                    <button className={styles.moreButton} onClick={() => { setCoverError(""); setOrganizingBook(book); }} aria-label={`Organize ${book.title}`}><ReaderIcon name="more" /></button>
                  </article>
                );
              })}
            </div>
          ) : activeFeed ? null : search ? (
            <div className={styles.emptyLibrary}><ReaderIcon name="search" /><h2>No matching reading</h2><p>Try another title or author.</p><button onClick={() => setLibrarySearch("")}>Clear search</button></div>
          ) : activeFolder ? (
            <div className={styles.emptyLibrary}>
              <ListeningBook />
              <h2>This folder is empty</h2>
              <p>Add a book, article, or file to this folder.</p>
              <button type="button" className={styles.startLibrary} onClick={() => setPanel("add")}><ReaderIcon name="plus" />Add to folder</button>
              <small>EPUB · PDF · TXT · DOCX · HTML · Markdown</small>
            </div>
          ) : (
            <div className={`${styles.emptyLibrary} ${styles.emptyLibraryBare}`}>
              <button type="button" className={styles.startLibrary} onClick={() => setPanel("add")}><ReaderIcon name="plus" />Add something to listen to</button>
            </div>
          )}
          {libraryLoaded && paginatedBooks.pageCount > 1 && (
            <nav className={styles.libraryPagination} aria-label="Document pages">
              <button type="button" aria-label="Previous page" disabled={paginatedBooks.page === 1} onClick={() => changeLibraryPage(paginatedBooks.page - 1)}><ReaderIcon name="back" /></button>
              <span aria-live="polite">Page {paginatedBooks.page} of {paginatedBooks.pageCount}</span>
              <button type="button" aria-label="Next page" disabled={paginatedBooks.page === paginatedBooks.pageCount} onClick={() => changeLibraryPage(paginatedBooks.page + 1)}><ReaderIcon name="arrow" /></button>
            </nav>
          )}
          {activeFeed && libraryLoaded && session && <FeedFolderPosts key={activeFeed.folder.id}
            source={activeFeed.source} token={session.access_token} onOpen={openSubscription}
            search={search} saved={new Set(folderBooks.map((book) => book.sourceIdentifier))} />}
          {(busy || message) && <div className={styles.libraryFootnote} role="status">{busy && <span className={styles.addSpinner} />} {message}</div>}
        </section>

        <aside className={styles.sourcesPane} aria-label="Sources">
          <div className={styles.sourcesHead}>
            <h2>Sources</h2>
            <p>Add from your files, the web, or connected drives.</p>
          </div>
          <div className={styles.sourcesList} aria-label="Add to your library">
            <button type="button" className={styles.sourceRow} disabled={busy} onClick={() => fileInputRef.current?.click()}><span className={styles.importIcon}><ReaderIcon name="upload" /></span><span><strong>Upload File</strong><small>EPUB, PDF, DOCX &amp; more</small></span><ReaderIcon name="plus" /></button>
            <button type="button" className={styles.sourceRow} onClick={() => setScanOpen(true)}><span className={styles.importIcon}><ReaderIcon name="scan" /></span><span><strong>Scan Pages</strong><small>Capture printed pages</small></span><ReaderIcon name="plus" /></button>
            <button type="button" className={styles.sourceRow} onClick={() => setPanel("url")}><span className={styles.importIcon}><ReaderIcon name="link" /></span><span><strong>Web Link</strong><small>Turn an article into audio</small></span><ReaderIcon name="plus" /></button>
            <button type="button" className={styles.sourceRow} onClick={() => setPanel("paste")}><span className={styles.importIcon}><ReaderIcon name="text" /></span><span><strong>Insert Text</strong><small>Notes, scripts, or a passage</small></span><ReaderIcon name="plus" /></button>
            <button type="button" className={styles.sourceRow} onClick={openGutenbergBrowser}><span className={styles.importIcon}><ReaderIcon name="book" /></span><span><strong>Free Books</strong><small>Indie and public domain books</small></span><ReaderIcon name="arrow" /></button>
            <button type="button" ref={subscriptionsTrigger} className={styles.sourceRow} aria-haspopup="dialog" onClick={() => setPanel("subscriptions")}><span className={styles.importIcon}><ReaderIcon name="subscriptions" /></span><span><strong>Subscriptions</strong><small>Follow writers, publications and feeds</small></span><ReaderIcon name="plus" /></button>
            <button type="button" className={styles.sourceRow} onClick={openLmsDialog}><span className={styles.importIcon}><DriveLogo /></span><span><strong>Google Drive</strong><small>Choose files or folders</small></span><ReaderIcon name="arrow" /></button>
            <button type="button" className={styles.sourceRow} onClick={() => openCloudDialog("dropbox")}><span className={styles.importIcon}><DropboxLogo /></span><span><strong>Dropbox</strong><small>Choose files from Dropbox</small></span><ReaderIcon name="arrow" /></button>
            <button type="button" className={styles.sourceRow} onClick={() => openCloudDialog("onedrive")}><span className={styles.importIcon}><OneDriveLogo /></span><span><strong>OneDrive</strong><small>Choose files from OneDrive</small></span><ReaderIcon name="arrow" /></button>
          </div>
          <details className={styles.rightsDetails}>
            <summary>Content rights</summary>
            <p>Before you add reading material: Use only content you have the rights to narrate, including your own work, public-domain material where you live, or content with permission or a suitable license. A free download or a purchased copy alone does not grant audio or sharing rights. <Link href="/terms">Read the content terms</Link>.</p>
          </details>
        </aside>
      </div>
      {panel === "notifications" && session && <NotificationsDialog key={session.user.id} notifications={notifications}
        token={session.access_token} openBook={openBook} openArticle={openSubscription} onClose={() => setPanel(null)}
        subscriptions={() => { setFeedFilters(allItems); setPanel("subscriptions"); }} />}
      {panel === "subscriptions" && <SubscriptionsDialog key={session?.user.id ?? "guest"} token={session?.access_token}
        onOpen={openSubscription} onClose={() => setPanel(null)} initialUrl={guestFeed}
        signIn={(address) => { setGuestFeed(address); signIn(); }} hidden={signingInForFeeds || upgradeOpen || redeemOpen}
        filters={feedFilters} onFilters={setFeedFilters} />}
      {panel === "add" && (
        <div className={styles.modalBackdrop} onMouseDown={() => setPanel(null)}>
          <div className={`${styles.modal} ${styles.addModal}`} role="dialog" aria-modal="true" aria-label="Add reading" onMouseDown={(event) => event.stopPropagation()}>
            <span className={styles.kicker}>Add Reading</span>
            <h2>What would you like to add?</h2>
            <div className={styles.folderChoices}>
              <button onClick={() => { setPanel(null); fileInputRef.current?.click(); }}>
                <span className={styles.addChoiceIcon}><ReaderIcon name="upload" /></span>
                <span><strong>Upload File</strong><small>EPUB, PDF, TXT, DOCX, HTML, or Markdown</small></span>
                <i>&gt;</i>
              </button>
              <button onClick={() => { setPanel(null); setScanOpen(true); }}><span className={styles.addChoiceIcon}><ReaderIcon name="scan" /></span><span><strong>Scan Pages</strong><small>Photograph and recognize printed text</small></span><i>&gt;</i></button>
              <button onClick={() => setPanel("url")}>
                <span className={styles.addChoiceIcon}><ReaderIcon name="link" /></span>
                <span><strong>Web Link</strong><small>Import an article from the web</small></span>
                <i>&gt;</i>
              </button>
              <button onClick={() => setPanel("paste")}>
                <span className={styles.addChoiceIcon}><ReaderIcon name="text" /></span>
                <span><strong>Insert Text</strong><small>Paste or type content directly</small></span>
                <i>&gt;</i>
              </button>
              <button onClick={openGutenbergBrowser}>
                <span className={styles.addChoiceIcon}><ReaderIcon name="book" /></span>
                <span><strong>Free Books</strong><small>Indie and public domain books</small></span>
                <i>&gt;</i>
              </button>
              <button aria-haspopup="dialog" onClick={() => setPanel("subscriptions")}><span className={styles.addChoiceIcon}><ReaderIcon name="subscriptions" /></span><span><strong>Subscriptions</strong><small>Follow writers, publications and feeds</small></span><i>&gt;</i></button>
              <button onClick={openLmsDialog}>
                <span className={styles.addChoiceIcon}><DriveLogo /></span>
                <span><strong>Google Drive</strong><small>Choose files or folders</small></span>
                <i>&gt;</i>
              </button>
              <button onClick={() => openCloudDialog("dropbox")}>
                <span className={styles.addChoiceIcon}><DropboxLogo /></span>
                <span><strong>Dropbox</strong><small>Choose files from Dropbox</small></span>
                <i>&gt;</i>
              </button>
              <button onClick={() => openCloudDialog("onedrive")}>
                <span className={styles.addChoiceIcon}><OneDriveLogo /></span>
                <span><strong>OneDrive</strong><small>Choose files from OneDrive</small></span>
                <i>&gt;</i>
              </button>
            </div>
            <div className={styles.modalActions}><button onClick={() => setPanel(null)}>Cancel</button></div>
          </div>
        </div>
      )}
      {scanOpen && <ScanDialog onClose={() => setScanOpen(false)} onComplete={async (result) => {
        if (!("book" in result)) return;
        const book = { ...result.book, parentId: activeFolderId ?? undefined };
        await saveNativeSource(book.id, result.pdf);
        await saveBook(book);
        libraryChanged();
        setBooks((current) => [book, ...current]);
        setLibrarySearch("");
        setMessage(`${book.title} was added to your private library.`);
        await openBook(book);
      }} />}
      {panel === "paste" && (
        <div className={styles.modalBackdrop} onMouseDown={() => !busy && setPanel(null)}>
          <form className={styles.modal} role="dialog" aria-modal="true" aria-label="Paste your reading" onMouseDown={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); void importPastedText(); }}>
            <span className={styles.kicker}>Insert Text</span><h2>Paste your reading</h2>
            <p>Paste your own notes or text you have the rights to narrate. FreeReader turns it into a readable, narratable document.</p>
            <label className={styles.fieldLabel}>Title (optional)<input maxLength={120} placeholder="Defaults to the first line" value={pastedTitle} onChange={(event) => setPastedTitle(event.target.value)} /></label>
            <label className={styles.fieldLabel}>Text
              <textarea
                autoFocus
                className={styles.pasteArea}
                placeholder="Paste or type your text here..."
                value={pastedText}
                disabled={busy}
                onChange={(event) => setPastedText(event.target.value)}
              />
            </label>
            <div className={styles.pasteMeta}>{pastedText.trim() ? `${pastedText.trim().split(/\s+/).length.toLocaleString()} words` : ""}</div>
            {importErrorMessage && <p role="alert">{importErrorMessage}</p>}
            <div className={styles.modalActions}>
              <button type="button" onClick={() => setPanel(null)}>Cancel</button>
              <button className={styles.primaryAction} disabled={busy || !pastedText.trim()}>
                {busy && <span className={styles.addSpinner} aria-label="Adding" />}
                {busy ? "Adding" : "Add to Library"}
              </button>
            </div>
            <div className={styles.modalPrivacy}>Pasted text is stored in this browser{enhanced ? " and synced to your account" : ""}.</div>
          </form>
        </div>
      )}
      {panel === "folder" && (
        <div className={styles.modalBackdrop} onMouseDown={() => setPanel(null)}>
          <form className={`${styles.modal} ${styles.folderModal}`} role="dialog" aria-modal="true" aria-label="New folder" onMouseDown={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); void createFolder(); }}>
            <span className={styles.kicker}>{activeFolder ? `Inside ${activeFolder.name}` : "On this device"}</span>
            <h2>New Folder</h2>
            <label className={styles.fieldLabel}>Folder name<input autoFocus maxLength={80} value={folderName} onChange={(event) => setFolderName(event.target.value)} /></label>
            <div className={styles.modalActions}><button type="button" onClick={() => setPanel(null)}>Cancel</button><button className={styles.primaryAction} disabled={!folderName.trim()}>Create</button></div>
          </form>
        </div>
      )}
      {panel === "deleteFolder" && activeFolder && deletingFolderContents && (
        <div className={styles.modalBackdrop} onMouseDown={() => !busy && setPanel(null)}>
          <div className={`${styles.modal} ${styles.folderModal}`} role="dialog" aria-modal="true" aria-label={`Delete ${activeFolder.name}`} onMouseDown={(event) => event.stopPropagation()}>
            <span className={styles.kicker}>Delete folder</span>
            <h2>Delete {activeFolder.name}?</h2>
            <p>{folderDocumentCount ? `Should the ${folderDocumentCount} ${folderDocumentCount === 1 ? "document" : "documents"} inside be deleted too?` : "This folder has no documents."} {deletingFolderContents.folders.length > 1 && "Folders inside it will also be removed."}</p>
            {folderDeleteError && <p role="alert" className={styles.folderDeleteError}>{folderDeleteError}</p>}
            <div className={styles.folderDeleteActions}>
              <button disabled={busy} onClick={() => setPanel(null)}>Cancel</button>
              {!!folderDocumentCount && <button disabled={busy} onClick={() => void deleteFolderAndContents(activeFolder, false)}>Keep documents in My library</button>}
              <button className={styles.deleteFolderConfirm} disabled={busy} onClick={() => void deleteFolderAndContents(activeFolder, true)}>{folderDocumentCount ? "Delete documents too" : "Delete folder"}</button>
            </div>
          </div>
        </div>
      )}
      {organizingBook && (
        <div className={styles.modalBackdrop} onMouseDown={() => !coverBusy && setOrganizingBook(null)}>
          <div className={`${styles.modal} ${styles.organizeModal}`} role="dialog" aria-modal="true" aria-label="Organize book" onMouseDown={(event) => event.stopPropagation()}>
            <span className={styles.kicker}>Organize Book</span>
            <h2>{organizingBook.title}</h2>
            <p>Move this book to a folder, or return it to the main library.</p>
            <div className={styles.organizeCover}>
              <BookCover book={organizingBook} />
              <div>
                <strong>Cover art</strong>
                <button type="button" disabled={coverBusy} onClick={() => coverInputRef.current?.click()}>{coverBusy ? "Saving cover…" : "Change cover"}</button>
                <small>JPG, PNG, or WebP</small>
              </div>
              <input ref={coverInputRef} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void updateBookCover(organizingBook, file);
              }} />
            </div>
            {coverError && <p role="alert" className={styles.coverError}>{coverError}</p>}
            <div className={styles.folderChoices}>
              <button disabled={coverBusy || !organizingBook.parentId} onClick={() => void moveBookToFolder(organizingBook)}>
                <span className={styles.libraryGlyph}>B</span>
                <span><strong>{organizingBook.parentId ? "Remove from Folder" : "My library"}</strong><small>Keep the book without a folder</small></span>
                {!organizingBook.parentId && <i>Current</i>}
              </button>
              {folderList.map((folder) => (
                <button key={folder.id} disabled={coverBusy || organizingBook.parentId === folder.id} onClick={() => void moveBookToFolder(organizingBook, folder.id)}>
                  <span className={styles.folderGlyph} />
                  <span><strong>{folder.name}</strong><small>{folderPath(folder, folders)}</small></span>
                  {organizingBook.parentId === folder.id && <i>Current</i>}
                </button>
              ))}
            </div>
            <div className={styles.organizeActions}>
              <button disabled={coverBusy} onClick={() => setOrganizingBook(null)}>Done</button>
              <button className={styles.destructiveButton} disabled={coverBusy} onClick={() => void deleteBook(organizingBook)}>Delete Book</button>
            </div>
          </div>
        </div>
      )}
      {panel === "url" && (
        <div className={styles.modalBackdrop} onMouseDown={() => !busy && setPanel(null)}>
          <form className={styles.modal} role="dialog" aria-modal="true" aria-label="Import reading from the web" onMouseDown={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); void importUrl(); }}>
            <span className={styles.kicker}>Import from Web</span><h2>Import reading from the web</h2>
            <p>Paste a link to an article or document you have the rights to narrate. FreeReader downloads supported documents directly and uses the article service when a web page cannot be read in your browser.</p>
            <label className={styles.fieldLabel}>Article or document URL<input autoFocus type="url" placeholder="https://example.com/article" value={url} onChange={(event) => setUrl(event.target.value)} /></label>
            {importErrorMessage && <p role="alert">{importErrorMessage}</p>}
            <div className={styles.modalActions}><button type="button" onClick={() => setPanel(null)}>Cancel</button><button className={styles.primaryAction} disabled={busy}>{busy && <span className={styles.addSpinner} aria-label="Importing" />}{busy ? "Importing" : "Import link"}</button></div>
            <div className={styles.modalPrivacy}>Imported content is stored in this browser{enhanced ? " and synced to your account" : ""}.</div>
          </form>
        </div>
      )}
      {panel === "lms" && <DrivePicker key={session?.user.id} token={session?.access_token}
        connection={lmsConnections?.connections.find((item) => item.provider === "google_drive")}
        available={lmsConnections?.available.google_drive !== false} loading={lmsLoading && !lmsConnections}
        busy={lmsBusy || !!lmsSyncing} importing={driveImport} completed={driveCompleted} books={books}
        error={lmsError} note={lmsNote} onClose={() => setPanel(null)} onImport={addDriveItem}
        onPickFiles={() => void pickDriveFiles()}
        onConnect={() => void connectLms("google_drive")} onDisconnect={() => void disconnectLmsProvider("google_drive")}
        onSync={() => void syncLmsNow("google_drive", true, { trigger: "manual" })} />}
      {panel === "dropbox" && <CloudPicker provider="dropbox" token={session?.access_token}
        connection={lmsConnections?.connections.find((item) => item.provider === "dropbox")}
        available={lmsConnections?.available.dropbox !== false} loading={lmsLoading && !lmsConnections}
        busy={lmsBusy || !!lmsSyncing} syncing={lmsSyncing === "dropbox"} importing={driveImport}
        completed={driveCompleted} books={books} error={lmsError} note={lmsNote}
        dropboxAppKey={lmsConnections?.dropboxAppKey} onClose={() => setPanel(null)}
        onPickFiles={() => void pickDropboxFiles()} onDisconnect={() => void disconnectLmsProvider("dropbox")}
        onConnect={() => { if (!session) { setPanel(null); signIn(); } }} />}
      {panel === "onedrive" && <CloudPicker provider="onedrive" token={session?.access_token}
        connection={lmsConnections?.connections.find((item) => item.provider === "onedrive")}
        available={lmsConnections?.available.onedrive !== false} loading={lmsLoading && !lmsConnections}
        busy={lmsBusy || !!lmsSyncing} syncing={lmsSyncing === "onedrive"} importing={driveImport}
        completed={driveCompleted} books={books} error={lmsError} note={lmsNote}
        onClose={() => setPanel(null)} onPickFiles={() => void pickOneDriveFiles()}
        onDisconnect={() => void disconnectLmsProvider("onedrive")}
        onConnect={(accountType) => {
          if (!session) { setPanel(null); signIn(); return; }
          if (accountType) void connectOneDriveProvider(accountType);
        }} />}
      {panel === "gutenberg" && (
        <div className={styles.modalBackdrop} onMouseDown={() => !busy && setPanel(null)}>
          <div className={`${styles.modal} ${styles.catalog}`} role="dialog" aria-modal="true" aria-label="Free Books" onMouseDown={(event) => event.stopPropagation()}>
            {previewBook ? <>
              <button className={styles.previewBack} onClick={() => setPreviewBook(null)}><ReaderIcon name="back" /> Free Books</button>
              <div className={styles.bookPreview}>
                {previewBook.cover_path ? <img src={assetUrl(previewBook.cover_path)} alt="" /> : <span className={styles.previewCover}>FR</span>}
                <div><span className={styles.indieBadge}>Indie Author</span><h2>{previewBook.title}</h2><p>by {previewBook.author_name}</p><small>{previewBook.reads} reads</small></div>
              </div>
              {previewBook.description && <p className={styles.previewDescription}>{previewBook.description}</p>}
              <section className={styles.previewExcerpt} aria-label="Opening excerpt">
                <h3>Opening excerpt</h3>
                {previewLoading ? <p role="status">Loading preview…</p> : previewExcerpt.length
                  ? previewExcerpt.map((text, index) => <p key={index}>{text}</p>)
                  : <p>Preview unavailable. You can still add this book to read it.</p>}
              </section>
              <div className={styles.modalActions}><button onClick={() => setPreviewBook(null)}>Back</button><button className={styles.primaryAction} onClick={() => addFeaturedBook(previewBook)}>Add</button></div>
            </> : previewGutenberg ? <>
              <button className={styles.previewBack} onClick={() => setPreviewGutenberg(null)}><ReaderIcon name="back" /> Free Books</button>
              <div className={styles.bookPreview}>
                <GutenbergCover book={previewGutenberg} preview />
                <div><h2>{gutenbergPreviewDetails?.title ?? previewGutenberg.title}</h2>
                  <p>by {gutenbergPreviewDetails?.authors.join(", ") || previewGutenberg.author || "Project Gutenberg"}</p>
                  {gutenbergPreviewDetails && <small>{[gutenbergPreviewDetails.languages.map(gutenbergLanguageName).join(", "), gutenbergPreviewDetails.epubSize ? `EPUB · ${formatBytes(gutenbergPreviewDetails.epubSize)}` : "EPUB"].filter(Boolean).join(" · ")}</small>}
                </div>
              </div>
              {gutenbergPreviewLoading && <p role="status">Loading book details…</p>}
              {gutenbergPreviewError && <p role="alert">{gutenbergPreviewError} You can still try adding this book.</p>}
              {gutenbergPreviewDetails?.summary && <section className={styles.previewExcerpt} aria-label="About this book"><h3>About</h3><p>{gutenbergPreviewDetails.summary}</p></section>}
              {!!gutenbergPreviewDetails?.subjects.length && <section className={styles.previewSection} aria-label="Shelves"><h3>Shelves</h3><div className={styles.previewSubjects}>{gutenbergPreviewDetails.subjects.slice(0, 8).map((subject) => <span key={subject}>{subject}</span>)}</div></section>}
              {gutenbergPreviewDetails?.rights && <section className={styles.previewSection} aria-label="Rights"><h3>Rights</h3><p>{gutenbergPreviewDetails.rights}</p></section>}
              <p className={styles.catalogRights}>Public-domain status may differ where you live. <Link href="/terms">Content rights</Link></p>
              <div className={styles.modalActions}><button onClick={() => setPreviewGutenberg(null)}>Back</button><button className={styles.primaryAction} disabled={busy} onClick={() => void importGutenberg(previewGutenberg)}>{importingBookId === previewGutenberg.id ? "Adding" : "Add"}</button></div>
            </> : <>
              <h2>Free Books</h2>
              <p className={styles.catalogRights}>Only add books you may lawfully narrate. Availability on Project Gutenberg does not guarantee audio or distribution rights in your location. <Link href="/terms">Content rights</Link></p>
              <form className={styles.catalogSearch} onSubmit={(event) => { event.preventDefault(); void searchGutenberg(); }}>
                <input aria-label="Search free books" placeholder="Title or author" value={query} onChange={(event) => setQuery(event.target.value)} />
                <button disabled={busy}>Search</button>
              </form>
              <div className={styles.categoryChips}>
                <button className={category === undefined && !query ? styles.categoryActive : ""} onClick={() => { setQuery(""); setCategory(undefined); void searchGutenberg("", undefined); }}>Popular</button>
                <button className={category === "indie" && !query ? styles.categoryActive : ""} onClick={() => { setQuery(""); setCategory("indie"); setGutenberg([]); }}>Indie</button>
                {gutenbergCategories.map(([id, name]) => <button key={id} className={category === id && !query ? styles.categoryActive : ""} onClick={() => { setQuery(""); setCategory(id); void searchGutenberg("", id); }}>{name}</button>)}
              </div>
              <div className={styles.catalogList}>
                {(category === "indie" || (category === undefined && !!query.trim())) && featuredBooks.filter((book) => !query.trim() || `${book.title} ${book.author_name}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map((book) => (
                  <article key={book.id}>
                    <button className={styles.catalogPreviewButton} onClick={() => setPreviewBook(book)} aria-label={`Preview ${book.title}`}>
                      {book.cover_path ? <img src={assetUrl(book.cover_path)} alt="" loading="lazy" /> : <span className={styles.miniCover}>FR</span>}
                      <span className={styles.catalogBookInfo}><strong>{book.title}</strong><small>{book.author_name}</small><span className={styles.catalogBookMeta}><span className={styles.indieBadge}>Indie Author</span>{book.reads} reads</span></span>
                    </button>
                    <button onClick={() => addFeaturedBook(book)}>Add</button>
                  </article>
                ))}
                {category !== "indie" && gutenberg.map((book) => (
                  <article key={book.id}>
                    <button className={styles.catalogPreviewButton} onClick={() => setPreviewGutenberg(book)} aria-label={`Preview ${book.title}`}>
                      <GutenbergCover book={book} />
                      <span className={styles.catalogBookInfo}><strong>{book.title}</strong><small>{book.author || "Project Gutenberg"}</small></span>
                    </button>
                    <button disabled={busy} onClick={() => importGutenberg(book)}>
                      {importingBookId === book.id && <span className={styles.addSpinner} aria-label="Adding book" />}
                      {importingBookId === book.id ? "Adding" : "Add"}
                    </button>
                  </article>
                ))}
              </div>
              <button onClick={() => setPanel(null)}>Close</button>
            </>}
          </div>
        </div>
      )}
      {upgradeFab}
      {upgradeDialog}
      {redeemDialog}
      {goldOfferDialog}
      {loginDialog}
    </main>
  );
}
