# Rebuild report, 8 December 2026

## What was built

| Feature | Where | State |
|---|---|---|
| Mutual fund NAV and multi-year charts | `/funds`, `/funds/[code]` | Charts work now |
| ETF scheme explorer and detail pages | `/etfs`, `/etfs/[code]` | Uses AMFI scheme facts and available fund portfolio/NAV records; trading metrics are unavailable |
| Public mutual fund overlap | `/overlap` | Public; uses uploaded holdings snapshots, with scheme-level reporting dates and source links |
| Private watchlist | `/watchlist`, save from a fund page | Supabase row-level security restricts rows to their owner |
| Email alerts: target price, % drop, daily/weekly/monthly | on fund and gold pages, list at `/alerts` | Working: a daily gold alert arrived by email |
| Gold, 24K and 22K, all-India, five readings a day | `/gold` | Working; history builds with each fetch |
| Gold mutual funds and ETFs | `/gold-funds` | Works now (125 options) |
| IPO tracker | `/ipo`, editing at `/admin/ipo` | Uses NSE/BSE public exchange sources; GMP is a separate optional IPO Guru feed |
| Learning centre | `/learn`, editing at `/admin/learn` | Published articles are public; drafts/review items are admin-only |
| Article-related YouTube videos | article pages | Server-side API and persistent cache are implemented; add `YOUTUBE_API_KEY` to enable results |
| New landing page sections | `/` | Works now |

## Sources, limits and timing (Indian time)

| Data | Source | Free limit | Fetched |
|---|---|---|---|
| NAV for every fund | AMFI daily file | none published | 10:30 am, 11:30 pm |
| Past NAV | mfapi.in | no number published | on chart views (reused for 6 hours), and once per tracked fund |
| Gold | gold-api.com | 6 requests a second | 9:00, 11:30, 14:00, 17:00, 20:00 |
| IPOs | NSE public feeds and BSE public issue pages | Exchange request limits apply | 10:00, 12:30, 15:00, 18:00 |
| Grey-market premium | IPO Guru, only when configured | Provider plan/terms apply; unofficial | Configured separately from IPO listing ingestion |
| News | GDELT | Provider rate limits apply | Hourly when scheduled |
| Email | your Gmail | about 500 recipients a day | right after NAV and gold fetches, one email per person per run |

Daily history is stored only for gold funds and funds someone has an alert on, to stay inside Supabase's 500 MB.

## Automatic updates on your laptop

With `LOCAL_SCHEDULER=on` in `.env`, the app runs the jobs itself at the times above while `npm run dev` is running.
A time missed while the laptop slept or the app was closed is run once afterwards. Past gold readings cannot be recovered.
It also loads past prices for tracked funds, every half hour. This is for your own use; customers need a deployed app.

## Known limitations

1. **Gold is a calculated estimate**, not a market quote: international price + 15% import duty (22K = 0.916 of 24K).
   It was about 1% above the IBJA figure seen on 7 December. GST and making charges are not included.
   IBJA publishes the real benchmark but asks pricing users to buy its API.
   If the government changes the duty, change `GOLD_IMPORT_DUTY_PERCENT`.
2. **Overlap holdings must be published to Supabase.** Run `npm run holdings -- YYYY-MM`, then `npm run holdings:publish -- YYYY-MM`; local JSON is only a development fallback. Apply the current migrations first.
3. **Stock and general ETF company research pages are not implemented yet.** The existing stock table is used for holdings joins, not company fundamentals. No verified stock-data provider is configured.
4. **YouTube results need `YOUTUBE_API_KEY`.** The learning centre remains article-first; article admins configure search phrases and cached results appear only when a key is set.

## Before you launch commercially

- **Grey market premium:** calling it "rumoured price" does not change what it is. On 23 November 2026
  [SEBI asked](https://www.sebi.gov.in/sebi_data/attachdocs/nov-2026/1795441481174.pdf) registered intermediaries and
  market participants to stop publishing it. Ask a lawyer whether that includes you. To switch it off, leave the field empty.
- **Terms I could not confirm:** mfapi.in states nothing about commercial use; I found no readable terms for
  ipoalerts or AMFI data. Write to them.
- **Terms confirmed:** [gold-api.com allows commercial use](https://gold-api.com/terms).
- **Hosting:** Vercel's free plan is for non-commercial use only. Use another host or pay.
- **Supabase free plan:** pauses after a week without activity and has no automatic backups.
- **Email:** alerts go from your personal Gmail for now, so customers see that address and you share its daily limit.
  Before launch, move to your own domain and an email service (only the `SMTP_*` settings need to change).
  Supabase's built-in sign-up email is very limited, so give it an SMTP server too.
- You will be holding people's email addresses, so publish a privacy policy.

## Setup (steps 1 to 3 are done)

1. Apply every migration in `supabase/migrations` in filename order, including the latest holdings and learning-centre migrations.
2. Add to `.env` (see `.env.example`): `CRON_SECRET`, `SMTP_USER`, `SMTP_PASSWORD`, and `ADMIN_EMAILS`.
   IPO ingestion reads public NSE/BSE sources and does not require an `IPOALERTS_API_KEY`.
   Set `LOCAL_SCHEDULER=on` and restart `npm run dev` if you want scheduled local updates.
3. Check email with `npm run job -- email`. Load data: `npm run job -- nav`, then `npm run job -- gold`, then `npm run job -- backfill`.
   Backfill does 8 funds a run, so all gold funds take about 17 runs (about 8 hours once scheduled).
4. After deploying, set `APP_URL`, edit the two placeholders in `supabase/schedule.sql` and run it. Then remove `LOCAL_SCHEDULER` from `.env`.
   Apply database migrations with `supabase db push` before running the exchange IPO job.

The `nav` job also corrects fund houses that are wrong in the saved data (for example 360 ONE shown under WhiteOak).

## Historical rebuild note

Earlier notes below described functionality removed during a prior rebuild. The current repository contains overlap calculations, a local holdings importer, portfolio analysis helpers, and CAS parsing groundwork. Deployed overlap data now requires publishing holdings snapshots to Supabase.

To get old code back:
- your friend's original: branch `Ratchan`
- the revamped UI with those features: local branch `backup/ui-before-rebuild` (not pushed)

## Tested

- 7 unit tests (`npm test`): price file reading, gold maths, alert rules, IPO dates.
- All migrations on a throwaway in-memory Postgres, with the real AMFI file (14,256 funds; 241 zero-price rows skipped),
  and checks that one person cannot see, change or forge another's records.
- Live gold and NAV fetches in dry-run mode (nothing saved). Job addresses refuse callers without the secret.
- Production build, and pages in the browser.

## Confirmed on your setup, 8 December

- The database file ran, and the NAV, gold and backfill jobs saved data.
- A daily gold alert you set in the app arrived in your Gmail.

## Not tested

- Target price and percentage drop alerts are covered by unit tests only, not by a real email.
- The IPO fetch has not run against ipoalerts (no key yet), so its field mapping follows their documentation only.
- IPO editing at `/ipo/admin` has not been clicked through.
- `supabase/schedule.sql` needs a deployed app, so it has not run.

## Credit card centre

The public `/credit-cards` section includes a filtered directory, individual card pages, comparison of two to four cards, a spending finder, an alternatives finder, a reward calculator and an eleven-guide learning centre. Public research pages do not require login. Admin editing lives at `/admin/credit-cards` and is restricted to accounts whose Supabase `app_metadata.role` is `admin`.

The ingestion job reads CardAdvisor's `cards.json`, `lounges.json` and `changes.json` open datasets. CardAdvisor states a CC BY 4.0 licence and requests attribution; public pages link to its open dataset. Its open catalogue has useful baseline fields, but does not provide complete issuer terms, all category exclusions, or the detailed conditions behind every benefit. Those fields remain unknown until a source is attached and verified. The dataset's `lastVerified` field is treated as a provider change stamp, not an issuer verification date. The API's detailed reviewed data requires a separate key; no API key is required for the open files.

The finder uses the published cash-equivalent reward rates, but does not stack base and accelerated rates. It excludes rewards with caps or merchant limits when the open source does not state enough to calculate the amount, and labels the estimate partial. Unknown fees remain unknown. No live issuer scraping or PDF extraction is claimed; issuer sources and fact edits are available in the admin workflow. Before publication, confirm CardAdvisor licence/attribution remains current and verify terms directly with the issuing bank.

To initialize a deployment: apply `supabase/migrations/202612100006_credit_card_intelligence.sql`, deploy the app, configure `APP_URL` and `CRON_SECRET`, then run `npm run job -- credit_cards --dry` against the running app. If the dry run reports the source catalogue and metadata successfully, run `npm run job -- credit_cards` once to populate the public directory. The daily job is scheduled in `supabase/schedule.sql`; that schedule file must be pointed to the deployed app and applied separately. The migration and source import have not been applied to the configured Supabase project from this workspace.

Credit card checks: `npm run typecheck`, `npm test` and `npm run build`. Tests cover estimate caps/unknown fees and CardAdvisor dataset validation; they do not replace validating the records returned by a real Supabase import.
