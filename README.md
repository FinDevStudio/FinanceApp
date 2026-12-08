# Fundscope

Tracks Indian mutual fund NAVs, gold rates and IPOs, with email alerts. Next.js + Supabase.

```bash
npm install
cp .env.example .env   # only if you have no .env yet, then fill it in
npm run dev
```

- Database: run the files in `supabase/migrations` in order.
- Fetch data: `npm run job -- nav` (also `gold`, `ipo`, `backfill`; add `--dry` to save nothing).
- Automatic on your computer: set `LOCAL_SCHEDULER=on` in `.env` and keep `npm run dev` running.
- Checks: `npm test`, `npm run typecheck`, `npm run build`.

Sources, schedule, limits and launch notes are in [docs/REPORT.md](docs/REPORT.md).
