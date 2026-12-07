<<<<<<< HEAD
﻿# Fundscope â€” Mutual Fund Intelligence

Fundscope reads official AMFI scheme and NAV data into Supabase. Portfolio comparison uses the latest AMFI scheme-wise disclosure already stored in Supabase; Compare does not call an external provider.

## Stack

- Next.js App Router, TypeScript, Tailwind CSS
- Supabase Auth and PostgreSQL with Row Level Security
- Python ingestion jobs scheduled with GitHub Actions
- AMFI NAV file: [portal.amfiindia.com/spages/NAVAll.txt](https://portal.amfiindia.com/spages/NAVAll.txt)
- AMFI portfolio portal: [Scheme-wise disclosure](https://www.amfiindia.com/otherdata/scheme-wise-disclosure)

## Local setup

1. Install Node.js 20+ and Python 3.11+.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`; configure the public Supabase URL and anon key there. Put `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` only in the private ingestion environment.
4. Apply the migration files in order. In a linked Supabase CLI project, run `npx supabase db push`; otherwise run the SQL files under `supabase/migrations` in order in the Supabase SQL editor.
5. Install ingestion dependencies with `py -m pip install -r ingestion/requirements.txt`.
6. Run the initial scheme/NAV sync with `py ingestion/amfi_nav.py`.
7. Run the full available portfolio scan with `py ingestion/amfi_portfolio.py`. The run writes a coverage report to `ingestion/reports/` and also stores it in `data_ingestion_logs.coverage_report`.
8. Start the website with `npm run dev`.

## Automation

Add GitHub repository secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. `.github/workflows/amfi-nav.yml` refreshes NAV daily (00:00 Asia/Kolkata). `.github/workflows/amfi-portfolio.yml` checks AMFI on the 12th at 00:00 Asia/Kolkata and can also be run with **Actions â†’ AMFI portfolio disclosures â†’ Run workflow**. Both workflows use the same ingestion concurrency group.

## Data and coverage limits

- NAVAll contains scheme codes, AMC section headings, category/type headings, plan, option, ISINs, NAV and NAV date. The importer preserves other metadata where the NAV file does not provide it. Benchmark and launch date remain blank until AMFI exposes them in a machine-readable official source.
- AMFI's scheme-wise disclosure portal supplies AMC/quarter selectors and a JSON/Excel download endpoint. The importer discovers those options from the official page, tries the most recent available quarters, maps rows to schemes only when the mapping is unique, and retains older stored holdings if no newer disclosure can be mapped.
- AMFI may return no file for an AMC/quarter, omit fields such as quantity or sector, or publish different workbook layouts. The importer reports those gaps and does not create synthetic holdings. Each saved scheme stores one current snapshot and its quarter-end reporting date.
- As of the first live check on 7 December 2026, AMFI returned `No data found`/`Nil` for the latest and sampled prior-quarter requests for several AMC IDs. The initial run report determines actual coverage; do not interpret zero rows as complete coverage.
- Overlap is calculated only for security rows with an ISIN and equity/stock classification when supplied. Pair overlap is the sum of the lower reported weight for each common ISIN. Dates may differ across schemes; the UI flags missing and older-than-six-month snapshots.
- Data availability varies by scheme and AMC. A successful code build or workflow run does not imply all schemes have disclosures.

See [API reference](docs/api.md) and [calculation methods](docs/calculations.md).

## Security and sources

Public data tables use read-only RLS for website clients. Ingestion uses the Supabase service role from a private runner; never set that key as `NEXT_PUBLIC_*`. RapidAPI configuration and runtime calls have been removed.

Mutual fund investments are subject to market risks. Fundscope provides research and informational tools, not investment advice.

=======
# FinanceApp
>>>>>>> 19184529e8b64f68a0f98b4420f004d2b72bae82
