import type { Metadata } from "next";
import Link from "next/link";
import CtaButton from "../components/CtaButton";
import HeroDemo from "../components/HeroDemo";
import AppDownloadButtons from "../components/AppDownloadButtons";
import FeedbackCarousel from "../components/FeedbackCarousel";
import ReadingSupportSection from "../components/ReadingSupportSection";
import HubHero from "../components/HubHero";
import SourcesSection from "../components/SourcesSection";
import { SPEECH_LANGUAGES } from "../languages";
import { siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: { absolute: "FreeReader — The reading hub of the internet" },
  description:
    "Bring PDFs, EPUBs, textbooks, reports, articles, RSS feeds, and files from Google Drive, OneDrive, SharePoint, and Dropbox into one listening feed. FreeReader reads it all aloud on web, iPhone, and Chrome.",
  alternates: { canonical: "/" },
};

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M4 10h11M11 5l5 5-5 5" />
    </svg>
  );
}

export default function Home() {
  const appStructuredData = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "FreeReader",
    url: siteUrl,
    description:
      "The reading hub of the internet. Bring PDFs, EPUBs, textbooks, reports, articles, RSS feeds, and files from Google Drive, OneDrive, SharePoint, and Dropbox into one listening feed.",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web, iOS, Chrome",
    installUrl: [
      "https://apps.apple.com/app/voicereader-text-to-speech/id6808351587",
      "https://chromewebstore.google.com/detail/freereader-text-to-speech/nkndgadokffoldebphmdphjepcedcakc",
    ],
    offers: [
      { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD", description: "One hour of free listening per day" },
      { "@type": "Offer", name: "Gold monthly", price: "5", priceCurrency: "USD", description: "Unlimited audiobook audio, billed monthly" },
      { "@type": "Offer", name: "Gold yearly", price: "39", priceCurrency: "USD", description: "Unlimited audiobook audio, billed yearly" },
    ],
  };
  return (
    <main className="landing">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(appStructuredData) }} />
      <HubHero />

      <SourcesSection />

      <section className="reader-feedback" aria-label="What Our Readers Say">
        <FeedbackCarousel />
      </section>

      <section className="section audiobook-story" id="demo" aria-labelledby="audiobook-story-heading">
        <div className="wrap audiobook-story-layout">
          <span className="eyebrow">Hear it for yourself</span>
          <h2 id="audiobook-story-heading">Try it with any language</h2>
          <p className="audiobook-story-lead">
            Paste a passage and hear it read aloud. FreeReader detects the language automatically and picks a natural
            voice from its library of 32 languages.
          </p>
          <HeroDemo />
        </div>
      </section>

      <ReadingSupportSection />

      <section className="section" aria-labelledby="listening-questions-heading">
        <div className="wrap pricing-faq listening-faq">
          <h2 id="listening-questions-heading">Questions about FreeReader</h2>
          <h3>What is FreeReader?</h3>
          <p>
            FreeReader is the reading hub of the internet. It brings your documents, books, articles, feeds, and cloud
            files into one listening feed and reads them aloud in natural voices — so you can listen instead of read,
            or follow along as you hear every word.
          </p>
          <h3>What can I import into FreeReader?</h3>
          <p>
            Almost anything you want to read: PDFs, EPUBs, textbooks, reports, articles, and RSS feeds, plus files from
            Google Drive, OneDrive, SharePoint, and Dropbox. You can also paste text directly or upload documents from
            your device.
          </p>
          <h3>Is FreeReader free?</h3>
          <p>
            Yes. Listen for up to one hour a day for free. <Link href="/pricing">FreeReader Gold</Link> gives you
            unlimited audiobook listening for $39 per year or $5 per month.
          </p>
          <h3>Does FreeReader help with dyslexia and ADHD?</h3>
          <p>
            Yes, FreeReader was specifically built with dyslexic and ADHD readers in mind. FreeReader supports
            word-level highlighting to help with focus and dyslexic-friendly fonts, screen tinting, and word spacing
            controls.
          </p>
          <h3>Is FreeReader available on iPhone and Chrome?</h3>
          <p>
            Yes. <a href="https://apps.apple.com/app/voicereader-text-to-speech/id6808351587">Download FreeReader on the App Store</a>,
            add the <a href="https://chromewebstore.google.com/detail/freereader-text-to-speech/nkndgadokffoldebphmdphjepcedcakc">FreeReader Chrome extension</a>,
            or use the web reader in your browser. Your library and place follow you across them.
          </p>
          <h3>Does FreeReader work for schools?</h3>
          <p>
            Yes. <Link href="/school">FreeReader EDU</Link> helps students who struggle with reading listen and follow
            along with assigned materials.
          </p>
        </div>
      </section>

      <section className="section language-section" aria-labelledby="languages-heading">
        <div className="wrap language-layout">
          <div className="language-copy">
            <span className="eyebrow">Every kind of reading</span>
            <h2 id="languages-heading">Listen in {SPEECH_LANGUAGES.length} languages.</h2>
            <p>
              From textbooks and reports to novels and morning feeds, FreeReader finds a natural voice for whatever
              you bring in.
            </p>
            <CtaButton />
          </div>
          <ul className="language-list">
            {[...SPEECH_LANGUAGES]
              .sort(([, first], [, second]) => first.localeCompare(second, "en"))
              .map(([code, name]) => <li key={code}><span>{code}</span>{name}</li>)}
          </ul>
        </div>
      </section>

      <section className="final-cta">
        <div className="wrap final-cta-inner">
          <span className="eyebrow">Ready when you are</span>
          <h2>Bring anything.<br />Hear it anywhere.</h2>
          <p>Start with one free hour every day. Your books, documents, articles, and feeds — one listening feed, wherever you are.</p>
          <div className="final-actions">
            <Link className="button" href="/reader/audiobooks">Start listening <ArrowIcon /></Link>
            <AppDownloadButtons />
          </div>
        </div>
      </section>
    </main>
  );
}
