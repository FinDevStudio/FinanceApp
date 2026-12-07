# API reference

Fund metadata and stored portfolio data are read from Supabase with RLS. Compare never calls an external holdings API and never downloads disclosures in response to a user click.

| Method and path | Inputs | Result |
|---|---|---|
| `GET /api/funds?q=&limit=&category=&plan=` | Optional search and filters; limit 1–500 | AMFI scheme details, NAV, AMC and available category/plan/option metadata |
| `GET /api/funds?facets=1` | None | Available category and plan filter options |
| `GET /api/funds/:schemeCode` | Numeric AMFI scheme code | Scheme metadata, NAV and official ISIN fields |
| `GET /api/funds/:schemeCode/nav?from=&to=` | ISO date bounds | Stored AMFI NAV history |
| `GET /api/funds/:schemeCode/holdings` | Numeric AMFI scheme code | Stored latest disclosure and reporting date |
| `POST /api/funds/compare` | JSON `{ "schemeCodes": [number, ...] }`, 2–6 unique codes | Pair overlap, shared holdings, dates and missing/stale status |
| `GET /api/funds/overlap?schemeCodes=1,2` | 2–6 comma-separated AMFI codes | Same stored overlap calculation |
| `GET /api/stocks/activity?type=&month=&limit=` | Optional event, first-day month, limit ≤100 | Available fund activity events |
| `GET /api/stocks/:uuid/fund-ownership` | Stock UUID | Stored scheme holdings by security |
| `GET /api/performance/rolling-returns?schemeCode=` | Numeric AMFI scheme code | Rolling returns where sufficient NAV history exists |
| `POST /api/calculators/direct-vs-regular` | Calculator inputs | Cost-related estimate; commission estimate remains unavailable |

## Portfolio disclosure ingestion

`py ingestion/amfi_portfolio.py` discovers AMCs and available quarters from AMFI's official Scheme-wise Disclosure portal and requests its public JSON/Excel endpoint. `--max-amcs N` is available for a limited smoke run; omit it for a full scan. `--max-quarters N` controls how far back the importer looks when an AMC has no current-quarter file. It writes a detailed JSON report under `ingestion/reports/` and records the same coverage report in `data_ingestion_logs`.

The database keeps only each scheme's latest current holdings. The reporting date is the quarter end represented by AMFI's selected disclosure quarter. Older data is rejected by the database RPC. A scheme row is matched to the scheme master only by an explicit AMFI code or an unambiguous AMC/name/ISIN match; ambiguous mappings are reported and left unchanged.

The website overlap endpoints use stored `current_fund_holdings`, match on underlying security ISIN, and include only equity/stock assets when AMFI supplies asset classification. No ISIN means the row is retained in the disclosure but excluded from overlap. Missing or older-than-six-month reporting dates are returned to the UI.
