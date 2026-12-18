# Subscriptions

Open **Subscriptions** in the library or visit `/reader/audiobooks#subscriptions`.
Discover is available to guests. Following, organizing, opening articles and
digests use the current Supabase account. Type a writer or publication, paste
a public link, or enter a research topic. Select **Author** to follow an author,
or **Subject** for an arXiv category or PubMed MeSH heading. Named publication
search runs locally against the directory. For other writers use their website.

**Latest** combines followed sources. Opening a post saves a plain-text reading
copy in the existing account-scoped browser library. Gold library sync and
normal playback limits apply. Unfollowing leaves saved copies in the library.
Only the reader’s playback controls request speech.

**Manage** supports labels, folders, refresh, opt-in daily email and OPML.
The import limit is 2 MB and 500 subscriptions per account. Nested folders
become a single path. Public links only: URLs, query definitions and content
are cached by the server and shared by subscribers to the same source. Do
not submit personal feeds or access credentials. PubMed API searches export
as search links with FreeReader query attributes for reimport. Other readers
may skip these links. arXiv queries export as Atom URLs.

## Directory review • December 18, 2026

The directory in `app/reader/subscriptions.ts` uses the following live sources.
Each listed endpoint returned parseable feed entries or research records.
Keep this review with any changes to the directory. Public syndication and
reuse licenses have different scopes. Check exceptions and third-party rights
before adding content, and remove entries if publisher rules change.

| Sources | Guidance and scope |
| --- | --- |
| One Useful Thing, The Pragmatic Engineer, Lenny’s Newsletter, Construction Physics, Not Boring | [Substack publication feeds](https://support.substack.com/hc/en-us/articles/360038239391-Is-there-an-RSS-feed-for-my-publication) and [terms](https://substack.com/tos). Personal reader access to the publisher’s public feed only. No article scraping, private feeds or paid previews beyond what is syndicated. |
| Technology and Science on Medium | [Medium reader guidance](https://help.medium.com/hc/en-us/articles/214874118-Using-RSS-feeds-of-profiles-publications-and-topics). Use public topic feeds; retain publisher excerpts. |
| Global Voices, Global Voices Technology | [Attribution policy](https://globalvoices.org/about/global-voices-attribution-policy/). Credit author, source, link and license; indicate reformatting. |
| EFF Deeplinks | [EFF copyright policy](https://www.eff.org/copyright). Original material is CC BY 4.0 unless otherwise marked. |
| NASA, Creative Commons (WordPress) | [NASA media guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/) and [CC site license](https://creativecommons.org/). Use syndicated text with credit, exclude media. |
| NIST News | [NIST copyright and disclaimers](https://www.nist.gov/copyrights-disclaimers). Public information with attribution; copyrighted material is excluded. |
| PLOS ONE, PLOS Biology | [PLOS licenses and copyright](https://journals.plos.org/plosone/s/licenses-and-copyright). Use the Atom abstract when page caching is restricted. |
| arXiv: cs.AI, cs.LG | [API terms](https://info.arxiv.org/help/api/tou.html). Descriptive metadata including abstracts; link to arXiv for papers. |
| PubMed: Neurosciences, Diabetes Mellitus | [NCBI policies](https://www.ncbi.nlm.nih.gov/home/about/policies/), [E-utilities guidance](https://www.ncbi.nlm.nih.gov/books/NBK25497/) and [NLM conditions](https://www.nlm.nih.gov/databases/download/terms_and_conditions.html). Use citations and available abstracts with source links. Abstracts may be copyrighted. |

## Operation

The Next.js `/api/reader-feeds/*` proxy uses `KOKO_BACKEND_URL` and forwards
the user bearer token. Install the backend requirements and apply Alembic
revision `20261218_0057` before releasing the web UI. The backend scheduler
starts on the first HTTP request (including health checks), then runs
independently of site traffic. Keep a web process running. For dedicated
cron, set `FEED_AUTO_REFRESH=false` on web workers and run
`flask --app koko_backend:create_app refresh-freereader-feeds` every minute;
each invocation handles up to 25 sources and 10 due digests. Monitor queue
age as volume grows. Leases coordinate replicas. Successful polls are due
again in 45 minutes. Manual checks have a shared five-minute cooldown.
Publisher limits, errors and backoff can extend that interval. The inbox
keeps the latest 500 entries per source. Sites must advertise feeds via
HTML alternate links or use a supported platform URL.

Use `FEED_BLOCKED_DOMAINS` for additional comma-separated exclusions,
`FEED_NCBI_EMAIL` for the E-utilities contact, and `FEED_DIGEST_SENDER`
for a verified sender. Email also requires `BREVO_API_KEY`, `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY` and the correct `FREEREADER_SITE_URL`. A daily
digest lists up to 12 new unread titles, without article bodies, and is off
by default. The verified recipient is resolved at delivery time.

Run `npm test`, `npx tsc --noEmit` and `npx playwright test tests/browser/subscriptions.spec.ts`.
Backend coverage is in `tests/test_feeds.py` alongside the migration and
account sync suites.
