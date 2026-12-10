# API and public routes

Public research pages do not require an account. Personal records and admin writes use Supabase Auth and row-level security or admin-checked server routes.

| Method and path | Access | Result |
|---|---|---|
| `GET /api/funds?q=&limit=&category=&plan=` | Public | AMFI scheme search and available fund filters |
| `GET /api/fund-history?code=` | Public | Historical NAV series for an AMFI scheme |
| `GET /api/overlap?ids=` | Public | Pairwise and multi-fund stock overlap, exposures and alternatives from the newest available holdings |
| `GET /api/news?region=india\|world` | Public | Saved GDELT headlines, with a live fallback when no saved items are available |
| `GET /api/learn/videos?slug=` | Public published article only | Cached YouTube video metadata for the article's admin-configured search phrase; requires server-side `YOUTUBE_API_KEY` |
| `POST /api/cas` and `DELETE /api/cas` | Signed in; route currently hidden by middleware | Private statement identity report and deletion |
| `POST /api/admin/jobs` | Admin | Run a configured ingestion job |
| `GET /api/admin/articles` | Admin | Read drafts, review items, published articles and categories |
| `POST /api/admin/articles` | Admin | Create or update content; publishing requires a review date and source reference |
| `GET`, `POST`, `DELETE /api/admin/ipo` | Admin for writes | Read admin status or manage IPO rows |
| `POST`, `DELETE /api/admin/users` | Admin | Grant or remove admin access |

## Holdings publication

The overlap page reads public `current_fund_holdings` rows from Supabase, including each position's asset classification, reporting date, source URL and security ISIN. To publish a locally parsed snapshot:

```powershell
npm run holdings -- 2026-10
npm run holdings:publish -- 2026-10
```

The publisher uses the server-only `SUPABASE_SERVICE_ROLE_KEY`, matches the snapshot's AMFI codes to `mutual_fund_schemes`, and skips older reporting months. The CLI does not print environment values. Apply `202612100002_holdings_asset_type.sql` before publishing. Local files are used only as a development fallback when the database has no holdings rows or cannot be read.

## Learning content

`GET /learn` and `GET /learn/:slug` are server-rendered public pages. They return only rows with `status = 'published'`. Draft and review content is available only through the admin API. The learning migration seeds reviewed starter articles and categories. Set `APP_URL` to the deployed origin for absolute canonical, sitemap and structured-data URLs.

## Authentication and personal features

Sign-in supports password login, email verification codes, resend verification, password reset, and Google OAuth. Supabase email templates and redirect allow-lists must be configured in the Supabase project for those email flows to work. `GET /watchlist` and `/dashboard` require a signed-in user. The watchlist uses the existing user-owned tables and RLS; no public endpoint exposes private watchlist rows.

The YouTube Data API key is read only on the server. Set `YOUTUBE_API_KEY` and apply migrations `202612100004_youtube_video_cache.sql` and `202612100005_learning_video_queries.sql`. The application stores a bounded set of search-result metadata in `learn_video_cache`, keyed by the configured search phrase, and reuses it until expiry. The video player is loaded only after the visitor chooses Play.
