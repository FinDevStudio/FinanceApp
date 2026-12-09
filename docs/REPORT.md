# Rebuild report, 8 December 2026

## What was built

| Feature | Where | State |
|---|---|---|
| Mutual fund NAV and multi-year charts | `/funds`, `/funds/[code]` | Charts work now |
| Email alerts: target price, % drop, daily/weekly/monthly | on fund and gold pages, list at `/alerts` | Working: a daily gold alert arrived by email |
| Gold, 24K and 22K, all-India, five readings a day | `/gold` | Working; history builds with each fetch |
| Gold mutual funds and ETFs | `/gold-funds` | Works now (125 options) |
| IPO tracker | `/ipo`, editing at `/ipo/admin` | Ready; no IPOs entered yet |
| New landing page sections | `/` | Works now |

## Sources, limits and timing (Indian time)

| Data | Source | Free limit | Fetched |
|---|---|---|---|
| NAV for every fund | AMFI daily file | none published | 10:30 am, 11:30 pm |
| Past NAV | mfapi.in | no number published | on chart views (reused for 6 hours), and once per tracked fund |
| Gold | gold-api.com | 6 requests a second | 9:00, 11:30, 14:00, 17:00, 20:00 |
| IPOs | ipoalerts.in | 25 a day, 6 a minute, 1 IPO each | 10:00, 12:30, 15:00, 18:00 (up to 6 requests each) |
| Email | your Gmail | about 500 recipients a day | right after NAV and gold fetches, one email per person per run |

Daily history is stored only for gold funds and funds someone has an alert on, to stay inside Supabase's 500 MB.

## Automatic updates on your laptop

With `LOCAL_SCHEDULER=on` in `.env`, the app runs the jobs itself at the times above while `npm run dev` is running.
A time missed while the laptop slept or the app was closed is run once afterwards. Past gold readings cannot be recovered.
It also loads past prices for tracked funds, every half hour. This is for your own use; customers need a deployed app.

## Different from what you asked

1. **Gold is a calculated estimate**, not a market quote: international price + 15% import duty (22K = 0.916 of 24K).
   It was about 1% above the IBJA figure seen on 7 December. GST and making charges are not included.
   IBJA publishes the real benchmark but asks pricing users to buy its API.
   If the government changes the duty, change `GOLD_IMPORT_DUTY_PERCENT`.
2. **QIB, NII and retail figures must be typed in** at `/ipo/admin`. I found no free source I could use commercially.
   ipoalerts gives only the overall figure.
3. **Rumoured price (grey market premium) must also be typed in.** It shows only when you enter one, labelled unofficial.
4. **Upcoming IPOs may need typing in.** ipoalerts' pricing page says the free plan lists open issues only.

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

1. In the Supabase SQL editor, run `supabase/migrations/202612080001_trackers.sql`. It only adds things.
2. Add to `.env` (see `.env.example`): `CRON_SECRET`, `SMTP_USER`, `SMTP_PASSWORD`, and `ADMIN_EMAILS`.
   IPO ingestion now reads public NSE/BSE sources and does not require an `IPOALERTS_API_KEY`.
   Set `LOCAL_SCHEDULER=on` and restart `npm run dev` if you want scheduled local updates.
3. Check email with `npm run job -- email`. Load data: `npm run job -- nav`, then `npm run job -- gold`, then `npm run job -- backfill`.
   Backfill does 8 funds a run, so all gold funds take about 17 runs (about 8 hours once scheduled).
4. After deploying, set `APP_URL`, edit the two placeholders in `supabase/schedule.sql` and run it. Then remove `LOCAL_SCHEDULER` from `.env`.
   Apply database migrations with `supabase db push` before running the exchange IPO job.

The `nav` job also corrects fund houses that are wrong in the saved data (for example 360 ONE shown under WhiteOak).

## Removed

Fund comparison and overlap, holdings import, stock moves, rolling returns, fee calculator, all Python scripts
and both GitHub workflows. Old database tables and migrations were left in place.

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
