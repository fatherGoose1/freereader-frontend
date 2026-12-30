import type { Metadata } from "next";
import SupportWidget from "./components/SupportWidget";
import GoldAuthReturn from "./components/GoldAuthReturn";
import PasswordRecovery from "./components/PasswordRecovery";
import "@fontsource-variable/dm-sans/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.freereader.io"),
  title: {
    default: "FreeReader — The reading hub of the internet",
    template: "%s — FreeReader",
  },
  description:
    "Bring PDFs, EPUBs, textbooks, reports, articles, RSS feeds, and files from Google Drive, OneDrive, SharePoint, and Dropbox into one listening feed. FreeReader reads it all aloud on web, iPhone, and Chrome.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
      { url: "/icon.svg?v=4", sizes: "any", type: "image/svg+xml" },
    ],
    apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("freereader-app-theme")==="light")document.documentElement.dataset.appearance="light"}catch{}` }} />
      </head>
      <body><PasswordRecovery>{children}<SupportWidget /><GoldAuthReturn /></PasswordRecovery></body>
    </html>
  );
}
