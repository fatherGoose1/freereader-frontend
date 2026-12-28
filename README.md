# FreeReader frontend

The existing marketing site remains at `/`; the local-first web reader is at `/reader`.

FreeReader EDU is available at `/edu` on the feature-branch preview, with
host routing for `edu.freereader.io`. It uses the production backend and a
separate private schema/bucket. See [EDU_deploy steps.md](EDU_deploy%20steps.md)
for the rollout status and owner actions, and [EDU_IMPLEMENTATION.md](EDU_IMPLEMENTATION.md)
for the implementation design. Frontend production EDU stays disabled.

Every successful document addition opens it immediately in the reader on mobile and desktop, after saving it to the library. This includes uploaded files, pasted text, web-link imports, and books added from the Free Books catalog.

The floating `?` button across the site accepts an email address and support message. Submissions include the current page pathname (without query parameters) and go through the same-origin `/api/support-requests` proxy to the backend's private `freereader_support_requests` inbox; visitors do not need an account.

## Local architecture

- EPUB: `epub.js`
- PDF text: PDF.js, including a locally bundled worker
- Uploaded EPUB/PDF originals: retained locally in IndexedDB, with native EPUB.js/PDF.js rendering and passage highlighting; Original is the default when the file is available, with a per-book E-reader preference
- DOCX: Mammoth
- HTML and web articles: DOMParser and Mozilla Readability
- Markdown: a local parser mirroring the iOS app's readable-markdown rules
- Metadata, extracted blocks, reading position, and per-account sync revisions: IndexedDB
- Speech: always streamed from the Coco backend (`/api/tts`, compressed AAC) on desktop and mobile; no speech model runs on device
- Kokoro 82M covers its trained languages (English, Spanish, French, Hindi, Italian, Japanese, Portuguese, and Mandarin Chinese) with per-language voices; Supertonic 3 covers the remaining supported languages
- Playback: play the first passage, then generate ahead while playback continues (30-second target, capped at four passages)
- Audiobook speaking speed: 0.5–3.0× in Voice Settings, 1× by default; generated audio plays at its recorded rate without a separate playback-speed control
- Reader defaults: speaking speed, a voice per narration language, spoken-word highlighting, OpenDyslexic, text size, and preferred reading view are saved in browser storage for guests and in Supabase Auth user metadata for signed-in free and Gold accounts. The reader picks a single global voice for the current narration language; Gold document sync is separate.
- Font Settings in the reader add line spacing (1.0–2.5×), word spacing (0–0.3em), and six contrast-matched reading backgrounds alongside text size and OpenDyslexic. Spacing retains the original desktop/mobile default until changed; E-reader and Original EPUB update immediately, while Original PDF retains its embedded appearance and the E-reader applies these preferences.
- The reading toolbar's full-screen control opens a distraction-free document view with the sidebar, header, and player hidden; compact play/pause and exit controls remain available. Escape or the exit control returns to the same passage without resetting playback or preferences.
- Offline app shell: service worker and web app manifest

Web guests can generate 15 minutes of audiobook audio per UTC day. Free accounts have a separate hour per UTC day, while Gold has unlimited audiobook audio. Replaying cached audio is free. The `/api/reader-usage` and `/api/tts` proxies use the existing speech service secret to derive a daily guest key from Railway's `X-Real-IP`, browser user agent and primary language, falling back to the installation ID without an edge IP. A signed, HTTP-only cookie keeps the key stable across tabs and network changes. Deploy the backend guest quota support before the web changes.

The landing-page sample uses a separate short demo endpoint and remains playable without sign-in. Without a Gold subscription, EPUBs, PDFs, document text, and generated audio stay in the browser. A Gold subscriber signs in with Google through Supabase; FreeReader then gzip-compresses parsed document text and covers for private Supabase Storage and separately syncs small metadata and reading-position records through the Koko backend. Original source files and generated audio do not sync. Accounts are limited to 100 documents and each compressed cloud document is limited to 10 MiB.

Voice Settings offers Gold voice cloning for signed-in accounts through the same authenticated Phonon endpoints used by iOS. Record or import audio, select exactly ten seconds, and upload only the selected 24 kHz mono PCM16 WAV; the server stores the resulting voice on the account. English books can use these voices across web and iOS via `/api/v1/freereader/phonon/speech`. The backend shares three successful clones per UTC month and three stored voice slots across devices; failed attempts release reservations, while deleting a voice frees a slot but not a monthly credit. A Gold App Store purchase must be linked to the signed-in account before cloning is available. Older Narration Studio clones remain separate from Phonon voices.

Parker's published first voice is available for English narration to signed-in web readers and to iOS readers without sign-in. The web calls the server-side `/api/public-phonon-tts` proxy using its speech service credential and the reader's account token; only the explicitly published Parker embedding is accessible, and private account clones remain owner-only.

Gold's billing plan ids are `gold_yearly` and `gold_monthly`. The web reader and Chrome extension display actual amounts fetched from the backend's currently configured Stripe Prices; set both `STRIPE_GOLD_YEARLY_PRICE_ID` and `STRIPE_GOLD_MONTHLY_PRICE_ID` in Railway to the current active recurring Prices. New eligible yearly subscribers get a one-time 3-day trial with a payment method collected in Checkout. Stripe status `trialing` grants Gold, as does `active`; renewals and revocations are enforced by the existing signed webhook. Gold account sync remains Gold-only. Supabase's OAuth redirect allow-list must include the actual reader origin, `/reader/audiobooks`, and `/reader/chrome-connect`. See `../freereader-chrome/README.md` for extension build, anonymous purchases, linking, and deployment instructions.

Original preserves EPUB publisher markup, styles, images, and embedded fonts in paginated spreads; PDFs render original pages with a selectable text layer and narration highlights. PDFs use two-page spreads fitted to the desktop viewport and one width-fitted portrait page with vertical scrolling on mobile. PDF controls float in side gutters, giving the pages the full canvas height. Original and E-reader share the same full-width frame and far-left contents rail; PDF view, sizing, and page controls stay in their side gutters in either mode. E-reader text scrolls within the shared canvas. Switching views preserves playback and reading position. Older imports, URL imports, and books synced to a different browser can attach their matching original file from Original. Source files are removed with their local library book and do not enter cloud sync or author publishing. Scanned PDFs still require a readable OCR text layer.

**Reading Settings** is available from the reading toolbar and Audio settings, using the same right-side popover, heading, and switch styles as Font settings. Document-specific choices skip detected headers/footers/page numbers, footnotes/endnotes and note markers, parenthetical citations, all parentheses, square brackets, and optionally titles/headings. Readers can skip PDF page ranges, selected text, or a complete passage, preview the cleanup, and restore exclusions. Done saves the document settings and closes the popover. The original text stays intact. Cleanup settings are saved with the document and included in Gold document sync.

The same panel includes **Pronunciations**: add, edit, delete, and play a phonetic spelling for a word or phrase using the current narration voice, language, and speaking speed. Overrides match whole words/phrases case-insensitively, prefer longer phrases, and apply across documents in that language. They are stored in the existing guest/account-scoped reader preferences and Supabase Auth user metadata. Previews use the reader’s daily audio allowance. A speech-text fingerprint in each audio cache key makes changes apply even to previously generated passages; mapped word cues continue highlighting the original spelling.

PDF narration retains classified text spans and source-item locations for reversible cleanup and native highlights. Tagged PDF notes/artifacts, repeated margin text, position, spacing, font sizes, and matching numbered notes inform detection. The importer reads supported two-column layouts column-by-column and repairs discretionary line breaks while retaining original PDF locations. Existing PDFs with a locally retained original refresh once when reopened, with their saved position mapped onto the new passages. The original canvas and selectable text remain intact. Deploy the matching `koko-backend-gold` document-validation update before this frontend; no migration or new environment variables are required. Highlight opacity is applied once to the complete overlay so overlapping text rectangles cannot create darker bands.

Private PDF regression samples can be tested locally with `FREEREADER_PDF_SAMPLES=/path/to/samples npx tsx --test app/reader/pdfSamples.test.ts`. The source PDFs are not checked into the repository. Browser coverage for Reading Settings and pronunciation previews is in `tests/browser/reading-options.spec.ts`.

At mobile widths (up to 800px), the header shows only Library and chapter navigation. Playback starts as a compact play/pause and progress bar that can expand to reveal the full controls. A single right-side disclosure reveals the view toggle, text sizing/zoom, upgrade/support actions, and page navigation as small overlays; the PDF has no reserved side gutters. The controls reset to collapsed when opening a book. Desktop keeps its full header, player, and existing tools.

## Scan with your phone

In **Scan Pages → Scan with phone**, a signed-in reader can create a private QR
code and copyable link. Keep the computer's scanner open: it receives the finished
scan, saves the original PDF and recognized text, and opens the document. The
phone needs no sign-in and can capture pages or select multiple photos, review
cropped/full images, remove pages, and change page order (up to 20 pages).
Apple's native VisionKit document camera is app-only; the browser uses camera/photo
inputs and the existing on-device OpenCV edge detection, then the existing backend
PDF/Tesseract pipeline. If edge detection is unavailable, full-photo upload works.

Pairing links expire after **5 minutes**, can be claimed by only one browser, and
exchange for a **15-minute** single-document upload capability. The phone cannot
read the account/library or download the result. Uploads are API-validated on every
request, including expiry and cancellation; there are no mobile signed Storage
upload URLs. The secret is in the URL fragment, removed on opening, and kept in
per-tab session storage only. The mobile route disables consumer analytics and
referrers; the desktop scanner pauses consumer analytics while open. Cancelling
the computer handoff revokes the upload capability. Reloading the phone resumes
pairing, but unsent photos remain in memory and must be selected again.

Deploy `koko-backend-gold` with migration **20261123_0047** before this frontend.
The backend start script runs migrations automatically. No new environment
variables or OCR-worker deployment are required; existing OCR/Storage credentials
and allowed web origins apply. `scan-cleanup` also removes expired handoff records
after two days. EDU uses the same handoff with school staff authorization and
membership revalidation on every mobile upload.

## Account sync

Gold paywall analytics are available in Koko Analytics under **FreeReader → Web paywalls**.
Deploy `koko-backend-gold` before the web reader so it accepts the web trigger and
action enums and carries anonymous attribution through Stripe Checkout. The reader
uses `/api/telemetry` and the existing `FREEREADER_TELEMETRY_INGEST_TOKEN`. Only
signed Stripe events (`checkout.session.completed`, plus
`checkout.session.async_payment_succeeded` for delayed payment methods) record
conversions. A return to `?checkout=success` never records a purchase.

Only `freereader.io` and `www.freereader.io` send production consumer analytics.
Local and preview servers acknowledge telemetry without forwarding it, including
requests sent when a test tab closes. Playwright sets `FREEREADER_TEST=1` on its
server. For automated checks against the live site, send `X-FreeReader-Test: 1`
on FreeReader requests. Automated browsers also mark queued events with
`properties.is_test = 1`. The speech service records the same flag for test audio.
Koko Analytics excludes flagged events from Web paywalls. These markers do not
bypass authentication, change quotas, or switch Stripe to test mode.

Configure the browser with:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-publishable-or-anon-key
NEXT_PUBLIC_KOKO_BACKEND_URL=http://localhost:5001
```

Reader Google OAuth redirects back to `/reader/audiobooks`; author publishing uses that same existing callback and then returns to the original author form. IndexedDB remains authoritative and makes both anonymous and signed-in reading local-first. Document content uploads only after an import or metadata change; progress uploads at most every 30 seconds plus pause and background checkpoints. A versioned manifest and per-item revisions reserve conflict-detection semantics for future iOS support. Current reconciliation uses latest content and progress timestamps, while optimistic revisions reject stale document writes.

New FreeReader web reader Google signups send the 50% off Gold email offer opt-in after the OAuth return to the authenticated Koko backend, where it is stored in `freereader_accounts.gold_offer_opted_in` with `gold_offer_opted_in_at` (migration `20261027_0032` in `koko-backend-gold`). Sign-ins to accounts created earlier on iOS, in the Chrome extension, or elsewhere do not enroll in the email list. Reader Gold banners, upgrade buttons and the first-login offer appear only for signed-in free accounts that did not opt in; the reader uses the backend account flag, so it also works across devices. To identify free accounts to email, join `freereader_accounts.owner_id` to Supabase `auth.users.id::text` and read the email from `auth.users`, filtering on `gold_offer_opted_in = true` and `plan = 'free'`. Deploy the backend migration and API before this frontend change.

The reader also supports email/password account creation, sign-in, and password reset through the same Supabase project as Google and iOS. Supabase Auth sends confirmation/recovery emails and redirects to `/reader/audiobooks`; the gold backend accepts confirmed email JWTs and creates the free account on first use. Configure custom SMTP, email confirmation, and the redirect allowlist in Supabase as described in `../koko-backend-gold/README.md` under “FreeReader email sign-up and sign-in”.

Brevo's `freereader_gold_50_opt_in` automation email button links to `https://www.freereader.io/reader/audiobooks?offer=gold50`. The reader signs in if needed and automatically opens a separate, authenticated yearly Stripe Checkout with a server-applied 50% coupon, no trial and the same discounted renewal price. If the account is not eligible or checkout fails, the offer screen explains the problem instead of switching to a full-price checkout. Deploy the backend's `20261027_0033` migration and Brevo/Stripe offer API before deploying this frontend link.

For the three-day free-signup Brevo automation, use `https://www.freereader.io/reader/audiobooks?offer=gold25` as the email button URL. The reader signs in and opens an authenticated yearly Gold checkout with a server-applied 25% coupon (no trial, discounted renewals); only accounts added to the list by the backend and still eligible can open it. The backend's hourly cron job adds eligible accounts across web, iOS and Chrome to the existing Brevo list at the three-day mark; Brevo handles the email. See the backend README for the cron setup and historical-signup cutoff.

## Google Drive

Signed-in readers can connect Google Drive from **Add content** or the library
import grid. OAuth is handled by `koko-backend-gold`, which keeps provider tokens
encrypted server-side; the browser only reads connection status and files through
the same-origin authenticated `/api/reader-lms/*` proxy. New Google Drive
connections use the non-sensitive `drive.file` scope and Google's OAuth Picker
flow: readers browse their Drive folders in the Google Picker and select one or
more supported files, and only those selected files are shared with FreeReader.
Folder contents are not granted automatically under `drive.file`, so the reader
keeps the selected files as watched items and syncs them when they change while
preserving reading position. Imported files appear under a **Google Drive** root
library folder. Existing read-only connections keep the in-app folder picker
when the backend is configured for `GOOGLE_DRIVE_SCOPE_MODE=readonly`; that mode
requires restricted-scope verification/CASA. Google Classroom and Canvas LMS
backend routes remain implemented but are hidden in the reader UI.

Deploy backend migrations **20261215_0051**, **20261215_0052**,
**20261215_0053**, and **20261215_0054**, enable the Google Drive API and Google
Picker API, and configure `FREEREADER_LMS_TOKEN_KEY`, the `drive.file` scope, and
the Google OAuth client described in `../koko-backend-gold/README.md`.

## Dropbox and Microsoft OneDrive

Signed-in readers can also choose **Dropbox** or **OneDrive** in the library
import grid or **Add content** dialog. They use the same modal layout, status
states, parsing, storage, folders, and library behavior as Google Drive through
the shared `/api/reader-lms/*` proxy.

- **Dropbox** uses the official Dropbox Chooser SDK loaded with the public app
  key served by the backend (`DROPBOX_APP_KEY`). It requests direct links for
  multiple supported files only (folder navigation remains enabled), sends the
  selection to the backend immediately so links are downloaded before their
  four-hour expiry, and validates/cancels/blocks popups gracefully.
- **Microsoft OneDrive** uses the official File Picker v8 popup and MSAL browser
  authentication (`@azure/msal-browser`). Readers select a personal or work or
  school account; FreeReader uses the matching authority, picker URL/token
  resource, and read-only retrieval endpoint. The picker protocol validates
  message origin, popup window source, and channel ID, handles authentication,
  pick, close, and unsupported commands, and never logs access tokens.

Imported files appear under **Dropbox** or **Microsoft OneDrive** library
folders with their original filenames and metadata. Multiple selected files are
imported in one operation; per-file failures do not discard successfully
imported documents. Automatic background sync is not enabled for these
providers.

Deploy backend migration **20261217_0056** and configure `FREEREADER_LMS_TOKEN_KEY`,
`DROPBOX_APP_KEY`, and `ONEDRIVE_CLIENT_ID` as described in
`../koko-backend-gold/README.md`. The browser does not need new `NEXT_PUBLIC_*`
variables; the backend exposes only the public app key/client ID with connection
availability.

## Always-free user exports

The `always_free_email_google_users_<date>.csv` files in this repository list
FreeReader accounts that have always been free: no Stripe trial or subscription,
no Apple/iOS subscription (including expired), no paid or trial Chrome
installation, and a current `free` plan. They are operational reports and are not
consumed by the frontend or bundled into a build.

They are produced out-of-band by
`../koko-analytics/scripts/export-always-free-google-users.mjs` (not by this app).
Each row has `name,email,signup_date_utc,last_accessed_date_utc,audio_minutes_generated`.
To add the accounts that signed up since the previous snapshot, rerun the script
with `--since <previous date> --exclude <previous csv>`; the koko-analytics README
documents the columns and the exact command. Despite the filename, the exports
include every sign-in provider, not only Google-authenticated accounts.

## Author publishing

The book submission form is at `/authors/submissions`, with management at `/authors/dashboard`. The `/authors` route is reserved for a future author index.
It uses the existing Supabase client and Google account identity, not a separate login system.

The Koko backend's Railway start command runs `flask db upgrade` before serving requests. Its `20260930_0016` Alembic migration automatically creates the author schema in the **same Supabase project** used for existing FreeReader accounts. It adds `is_author boolean not null default false` to FreeReader's existing `freereader_accounts` account table, keyed by each Google user's Supabase ID, and creates separate `author_profiles`, `author_series`, and `author_books` tables. Supabase owns `auth.users` and Storage policies, so the backend creates a private image bucket through its existing service-role credentials on first upload and authorizes image reads through its own endpoint. No manual SQL, Supabase redirect changes, or new frontend environment variables are needed. Deploy the backend commit before the frontend commit so publishing is available when the UI goes live.

Entering an author route while signed in calls `enroll_author`, which verifies a Google identity and marks that existing user as an author. An anonymous visitor can fill out the form, but publishing, profile changes, image uploads, and draft submission require Google sign-in and are enforced by database row-level security. Regular reader sign-ins do not enroll authors.

The form persists text, metadata, original selected files, and cover/profile images in a separate browser IndexedDB database. It explicitly finishes saving before OAuth navigation, restores the same form on return, hides the sign-in prompt, and enables the submit buttons. Submission is never automatic. Local drafts are cleared only after a successful save. Browser storage must be available to preserve progress across the redirect.

Books use the same local EPUB, PDF, TXT, DOCX, HTML, Markdown, and pasted-text parsers as the reader. Publishing stores extracted chapters/blocks (up to 10 MiB of JSON), not original source files or generated audio. Selected input files retain the reader's 100 MB limit. Profile and cover images accept JPG, PNG, and WebP up to 5 MiB. Scanned PDFs need OCR before upload.

Published books open directly in the existing reader at `/books/<8-character-id>`, without requiring readers to sign in. Existing published links stay valid; titles and manuscript replacements never change a book's URL. The publisher can preview and choose a default reading voice (Heart by default), and must confirm publishing rights before a book goes live. Books opened through a public link are added to the reader's library automatically; opening them again from the library returns to the public book page, while its Back to library button returns to `/reader/audiobooks`. Reader-selected voice overrides are saved to their library and, for Gold subscribers, synced to their account. Profiles at `/authors/<slug>` show published books grouped by series, sorted by explicit, unique positive book order. The dashboard supports metadata and profile editing, series assignment/order/name changes, publish/unpublish, and copying full `https://www.freereader.io/books/...` share links. Unpublishing hides the book and cover from new anonymous requests; publishing again restores the same URL. Readers who already imported a book retain their local copy.

Public book/profile data uses the anonymous Supabase key with RLS; the backend checks visibility before serving images. Private drafts are visible only to their owner. The external Koko sync and speech APIs remain unchanged.

The reader's Free Books catalog lists published author titles before public-domain results. An author title opens a description and opening-excerpt preview; Add opens the published reader, which saves the book locally. Successful saves record one add per book and browser installation (also for public share links), so repeat openings do not inflate the count. The displayed read count starts at a fixed 10–30 per book and includes these recorded adds. Koko backend Alembic revision `20261006_0020` creates the add ledger and public counting functions in Supabase; deploy that backend migration before the frontend update.

## iOS parser parity

The web importer normalizes whitespace, uses the iOS Roman numeral/chapter/all-caps heading rules, and starts chapters at headings. Narration blocks are capped at 300 characters and pack complete sentences first. A sentence that exceeds the limit is split at clauses, then commas, with word and character fallbacks only when needed. Existing PDF imports are re-chunked when reopened, preserving source page associations and mapping the saved reading position to the new passages. The chunking revision is part of the audio cache key so old recordings cannot play against new highlights.

PDF pages retain source page numbers and line endings where PDF.js exposes them. EPUB spine items without headings receive fallback chapter names. HTML, DOCX, Markdown, lists, and block quotes map to the same heading/paragraph representation. Markdown front matter, code fences, raw HTML lines, and horizontal rules are omitted like they are on iOS. Web articles apply Readability followed by the iOS-style minimum-length, duplicate-block, link-density, and restricted-content checks.

Browser extraction is intentionally not byte-for-byte identical. PDF.js and PDFKit can return text in a different order for complex page layouts, Mammoth interprets DOCX styles instead of reading Word XML directly, and epub.js handles malformed packages differently from ZIPFoundation. Scanned PDFs still require OCR before import. Existing PDFs adopt sentence-first chunking when reopened; other previously imported formats keep their local blocks until re-imported.

## URL fallback

File and direct-URL imports share format detection: PDF signatures, EPUB/DOCX ZIP contents, MIME types, filename aliases, and HTML content. Redirected URLs and exposed `Content-Disposition` filenames are supported. Text decoding honors BOMs and declared charsets. Imports are limited to 100 MB and must contain readable body text. DOCX and Markdown use HTML as an intermediate representation but retain `docx` and `md` as their document format; plain-text links retain `txt`.

Web-link imports first use a browser `fetch` with a 15-second timeout. Direct PDF, EPUB, and DOCX links use the same local parsers as uploaded files. For web pages, if CORS, page access, or article extraction prevents it, `/api/import-url` forwards only the URL to the existing Koko Flask endpoint at `/api/v1/parryt/article-extractions`. Binary download/parse failures do not use the article service; users can download and upload the file if browser access is blocked. Configure the server-side adapter with:

```bash
KOKO_BACKEND_URL=https://your-koko-backend.example
PARRYT_API_TOKEN=your-existing-parryt-token
```

The token is never exposed to browser JavaScript. The backend response contains readable article text only; cleanup and local storage remain in the browser. No file import, Gutenberg EPUB, or TTS request uses this route.

Import events include `source` (`file`, `url`, `paste`, or `project_gutenberg`). Failures report the detected format (or `unknown` when it cannot be determined), `error_category`, `error_code`, `error_stage`, and an HTTP status when available. Fallback failures also retain the direct-fetch error category/code/status. These properties contain no document text, filenames, or URLs. Historical URL-import failures were always labeled `html`, and historical successful TXT/Markdown links were also relabeled `html`; those old events cannot identify the original format or exact cause.

## Development

```bash
npm install
npm run dev
npm run build
```

## Browser speech routing

| Device | Kokoro languages | Supertonic languages |
| --- | --- | --- |
| Desktop | Coco backend `POST /api/v1/freereader/speech` (Kokoro-82M FP32, compressed AAC) | Coco backend (Supertonic 3 FP32, compressed AAC) |
| Mobile | Coco backend `POST /api/v1/freereader/speech` (Kokoro-82M FP32, compressed AAC) | Coco backend (Supertonic 3 FP32, compressed AAC) |

All speech is synthesized by the backend; on-device speech has been retired. `narration.ts` owns routing: Kokoro's trained languages (English, Spanish, French, Hindi, Italian, Japanese, Portuguese, and Mandarin Chinese) use a `Server` Kokoro route through `remoteSpeech.ts` and the same-origin `/api/tts` proxy, while the remaining languages use the backend Supertonic route. Non-English Kokoro voice previews are generated on demand by `/api/voice-preview`; Supertonic and English previews remain bundled. Audio cache keys include the engine, variant, voice, and settings.

The shared capitalization normalizer is applied before forwarding every speech text to the backend, including single/batched standard speech, the landing demo, Premium speech, cloned-voice speech/reference transcripts, and generated previews. All-caps words use initial-cap form (`HELLO` → `Hello`, `HELLO WORLD` → `Hello World`), including decomposed accented characters. This changes spoken text without changing the displayed document.

The Kokoro backend model is pinned to `hexgrad/Kokoro-82M` FP32 and returns mono AAC in fragmented MP4; Supertonic additionally receives a pitch-preserving tempo correction outside its native 0.7–2.0× range so the reader's 0.5–3.0× speaking speed works for every voice.

Generation starts on playback demand. Once the first passage plays, both device classes prefetch a bounded window (30-second target, at most four following passages). Pause/navigation invalidates the look-ahead loop; an already-running passage may finish. Entire documents are not generated upfront.

### WASM and buffering

`scripts/prepare-ort.mjs` copies the pinned runtimes into `public/onnxruntime-web/1.29.0` before development/build. `next.config.ts` supplies COOP `same-origin` and COEP `require-corp` to documents and workers. Deployment proxies must preserve these headers.

Supertonic uses SIMD and graph optimization in a worker, with no nested ORT inference proxy. With `crossOriginIsolated` and `SharedArrayBuffer`, thread counts are capped at half the logical cores, at most **2 on mobile / 4 on desktop**; otherwise they use one thread. The denoising loop reuses output tensors as inputs and disposes intermediates. Supertonic posts an immutable Blob.

### Models and diagnostics

Mobile uses the [Soniqo INT8 export](https://huggingface.co/soniqo/Supertonic-3-ONNX-INT8) pinned at `11f5965fd0bc7dfb191a16d83772fc658a3c03d8`: 102,090,195 bytes of ONNX weights. This export derives from the same upstream Supertonic 3 revision used on desktop. Configuration and all ten voice styles still come from upstream revision `3cadd1ee6394adea1bd021217a0e650ede09a323`. Quantization can affect output quality; it is not bit-identical FP32 inference. Model weights retain their upstream OpenRAIL-M terms; see the linked model card.

Mobile classification includes iPhone, iPad (including desktop-mode Safari), and Android. It chooses the model size, not GPU eligibility. Model storage remains optional. Development console entries prefixed `[TTS]` include classification, GPU/adapter/device/probe results, exact fallback reasons, model/variant/bytes, provider, isolation/threads, inference time, generated duration, RTF (inference seconds / audio seconds), and playback-request-to-first-audio time including downloads and initialization. No document text is logged.

For generated audio, the backend/PostHog `first_playable_audio.time_to_first_playable_seconds` measures **synthesis start → playback start**, excluding GPU checks, downloads, and model/voice initialization. Workers send a `performance.timeOrigin + performance.now()` synthesis-start timestamp so the window can measure through audio handoff and playback. Cached audio retains request-to-playback timing because it has no synthesis step. Total cold-start latency remains separate in development diagnostics.

Run `npm test` for deterministic tests. For real browser inference:

```bash
npx playwright install chromium webkit
npm run build
RUN_MOBILE_TTS=1 TTS_HEADED=1 npm run test:mobile -- tests/browser/mobile-tts.spec.ts
```

Without `RUN_MOBILE_TTS`, routing/failure and bounded-pipeline tests avoid large downloads. With it, the tests exercise real full/mobile Kokoro and Supertonic models, validate non-silent WAV audio, and check cache reuse when storage survives navigation. `TTS_HEADED=1` permits hardware GPU testing; headless Chromium may return no adapter. WebKit's ephemeral automation contexts can evict Cache Storage on reload; the integration test also checks recovery from that eviction. These browser profiles do not reproduce physical iPhone memory limits or background suspension.
