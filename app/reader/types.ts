import type { SpeechLanguage } from "./speech";
import type { NarratorVoice } from "./voices";
import type { ReadingOptions, ReadingSpan, PdfSourceSpan } from "./readingOptions";

export type DocumentFormat = "epub" | "pdf" | "txt" | "docx" | "html" | "md";

export interface TextBlock {
  index: number;
  text: string;
  chapterIndex: number;
  isHeading: boolean;
  page?: number;
  readingSpans?: ReadingSpan[];
  pdfSourceSpans?: PdfSourceSpan[];
}

export interface Chapter {
  title: string;
  startBlockIndex: number;
}

export interface ReadingPosition {
  blockIndex: number;
  offsetSeconds: number;
  speed: number;
  updatedAt?: string;
}

export interface LibraryBook {
  // Local-only. Never send the local owner/version as document metadata.
  driveOwnerId?: string;
  driveModifiedAt?: string;
  id: string;
  title: string;
  author?: string;
  language?: SpeechLanguage;
  preferredVoice?: NarratorVoice;
  suggestedVoice?: NarratorVoice;
  format: DocumentFormat;
  sourceName: string;
  sourceIdentifier?: string;
  sourceUrl?: string;
  archiveIdentifier?: string;
  parentId?: string;
  size: number;
  createdAt: string;
  updatedAt: string;
  chapters: Chapter[];
  blocks: TextBlock[];
  position: ReadingPosition;
  chunkingRevision?: number;
  pdfNarrationRevision?: number;
  pdfExcludedItems?: Record<string, number[]>;
  pdfOriginalTextHash?: string;
  readingOptions?: ReadingOptions;
  cover?: Blob;
}

export interface LibraryFolder {
  driveOwnerId?: string;
  id: string;
  name: string;
  parentId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ParsedBook {
  title: string;
  author?: string;
  language?: SpeechLanguage;
  format: DocumentFormat;
  chapters: Chapter[];
  blocks: TextBlock[];
  pdfNarrationRevision?: number;
  pdfExcludedItems?: Record<string, number[]>;
  pdfOriginalTextHash?: string;
  cover?: Blob;
}

export interface AccountSyncRecord {
  key: string;
  ownerId: string;
  kind: "document" | "folder";
  itemId: string;
  revision: number;
  contentUpdatedAt: string;
  syncedAt: string;
}

export interface GutenbergBook {
  id: string;
  title: string;
  author?: string;
  detailUrl: string;
  coverUrl?: string;
}
