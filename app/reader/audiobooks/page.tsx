import type { Metadata } from "next";
import FreeReaderApp from "../FreeReaderApp";

export const metadata: Metadata = {
  title: "Audiobook Reader",
  description: "Listen to EPUBs, PDFs, documents, and articles for 15 minutes a day as a guest. Sign in for one free hour a day or get unlimited audio with Gold.",
  alternates: { canonical: "/reader/audiobooks" },
};

export default function AudiobookReaderPage() {
  return <div className="reader-app-route"><FreeReaderApp /></div>;
}
