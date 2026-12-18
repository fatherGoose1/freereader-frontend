# Subscriptions

Choose **Subscriptions** in the library or in **Add content**. Both open
the same modal. Existing `/reader/audiobooks#subscriptions` links open it too.
Sign in, paste a public RSS or Atom feed URL or a Substack link and choose **Follow**.
For `substack.com/@handle`, the modal previews `https://handle.substack.com/feed`.
If the publication uses a different name, paste its publication URL instead.
Platform badges are illustrative. There is no suggested feed list.
PubMed's [robots rules](https://pubmed.ncbi.nlm.nih.gov/robots.txt) disallow
automated retrieval of `/rss` links. Existing PubMed searches use E-utilities.

**Latest** combines followed sources. Opening a post saves a plain-text reading
copy in the existing account-scoped browser library. Gold library sync and
normal playback limits apply. Unfollowing leaves saved copies in the library.
Only the reader’s playback controls request speech.

**Manage** lets you search your feeds by name, folder or URL, organize them,
refresh, unfollow and export OPML. Choose a feed name to view its posts.
The modal only adds feeds by URL. Existing research subscriptions still work.
The API supports up to 500 subscriptions per account. URLs and content are
cached by the server and shared by subscribers to the same source. Do not
submit private feeds or access credentials.

## Publisher access notes • December 18, 2026

Public syndication and reuse licenses have different scopes. The following
notes document the publisher rules reviewed for feed ingestion, attribution
and licensed article extraction. Check exceptions and third-party rights.

| Sources | Guidance and scope |
| --- | --- |
| Substack | [Substack publication feeds](https://support.substack.com/hc/en-us/articles/360038239391-Is-there-an-RSS-feed-for-my-publication) and [terms](https://substack.com/tos). Personal reader access to the publisher’s public feed only. No article scraping, private feeds or paid previews beyond what is syndicated. |
| Medium | [Medium reader guidance](https://help.medium.com/hc/en-us/articles/214874118-Using-RSS-feeds-of-profiles-publications-and-topics). Use public feeds; retain publisher excerpts. |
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

Use `FEED_BLOCKED_DOMAINS` for additional comma-separated exclusions and
`FEED_NCBI_EMAIL` for the E-utilities contact. The email digest control is
hidden in the frontend. Leave `FEED_DIGEST_SENDER` unset to keep delivery
disabled. Delivery requires a verified sender, `BREVO_API_KEY`, `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY` and the correct `FREEREADER_SITE_URL`. A daily
digest lists up to 12 new unread titles, without article bodies, and is off
by default. The verified recipient is resolved at delivery time.

Run `npm test`, `npx tsc --noEmit` and `npx playwright test tests/browser/subscriptions.spec.ts`.
Backend coverage is in `tests/test_feeds.py` alongside the migration and
account sync suites.
