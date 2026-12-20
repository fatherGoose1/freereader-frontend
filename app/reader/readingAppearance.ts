import type { CSSProperties } from "react";

export const READING_BACKGROUNDS = {
  white: { label: "White", background: "#ffffff", text: "#3d4655", heading: "#283448", current: "#edf2ff", currentText: "#254895", hover: "#f4f6fc", word: "#aabaff", wordText: "#172f73" },
  cream: { label: "Warm Cream", background: "#fff3df", text: "#382f28", heading: "#302820", current: "#ead9ba", currentText: "#302820", hover: "#f7e7ca", word: "#dfc98f", wordText: "#302820" },
  yellow: { label: "Soft Yellow", background: "#fff8ce", text: "#353020", heading: "#292617", current: "#eee3a3", currentText: "#292617", hover: "#f7ebaf", word: "#e5d78b", wordText: "#292617" },
  blue: { label: "Light Blue", background: "#e8f2ff", text: "#29394f", heading: "#213149", current: "#c9dbf5", currentText: "#203559", hover: "#d9e8fc", word: "#adcaef", wordText: "#203559" },
  green: { label: "Soft Green", background: "#e9f5e7", text: "#293e30", heading: "#203428", current: "#cde8ca", currentText: "#24402b", hover: "#dcf0d9", word: "#b8dcae", wordText: "#24402b" },
  charcoal: { label: "Charcoal", background: "#1d2430", text: "#f2f4fa", heading: "#ffffff", current: "#334760", currentText: "#ffffff", hover: "#2b394b", word: "#4d6687", wordText: "#ffffff" },
  dark: { label: "Dark mode", background: "#090e20", text: "#eef4ff", heading: "#f2f7ff", current: "#263354", currentText: "#f4f8ff", hover: "#141d34", word: "#98abff", wordText: "#090e20" },
  black: { label: "True Black", background: "#000000", text: "#e4e4e7", heading: "#fafafa", current: "#27272a", currentText: "#fafafa", hover: "#18181b", word: "#d4d4d8", wordText: "#09090b" },
} as const;

export type ReadingBackground = keyof typeof READING_BACKGROUNDS;

export function readingColors(background: ReadingBackground) {
  const colors = READING_BACKGROUNDS[background];
  return {
    "--reading-background": colors.background,
    "--reading-text": colors.text,
    "--reading-heading": colors.heading,
    "--reading-current": colors.current,
    "--reading-current-text": colors.currentText,
    "--reading-hover": colors.hover,
    "--reading-word": colors.word,
    "--reading-word-text": colors.wordText,
  } as CSSProperties;
}
