# Fundscope

Tracks Indian mutual fund NAVs, gold rates and IPOs, with email alerts. Next.js + Supabase.

```bash
npm install
cp .env.example .env   # only if you have no .env yet, then fill it in
npm run dev
```

- Database: run the files in `supabase/migrations` in order, including the latest holdings, learning-centre and credit-card migrations.
- Email/password sign-in uses a five-minute email OTP. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and a random `OTP_SECRET` of at least 32 characters on the server, then apply `supabase/migrations/202612130001_email_password_otp.sql`. Keep `OTP_SECRET` and `SUPABASE_SERVICE_ROLE_KEY` server-only.
- Fetch data: `npm run job -- nav` (also `gold`, `ipo`, `backfill`; add `--dry` to save nothing).
- Holdings: `npm run holdings -- YYYY-MM`, then `npm run holdings:publish -- YYYY-MM` to publish the parsed snapshot to Supabase for the public overlap tool.
- Learning: published guides are public at `/learn`; admins manage draft, review and published articles at `/admin/learn`.
- Credit cards: public directory, comparison, finder, alternatives, calculator and eleven educational guides are under `/credit-cards`. Run `npm run job -- credit_cards --dry` to verify the CardAdvisor dataset shape without writing; run `npm run job -- credit_cards` to import it. The Admin page also has a manual source and card review editor.
- Automatic on your computer: set `LOCAL_SCHEDULER=on` in `.env` and keep `npm run dev` running.
- Checks: `npm test`, `npm run typecheck`, `npm run build`.

Sources, schedule, limits and launch notes are in [docs/REPORT.md](docs/REPORT.md).

CardAdvisor's open dataset is licensed CC BY 4.0; the public pages attribute it. Its open files do not provide complete issuer exclusions, fee terms, or all benefit conditions. Missing facts stay blank, and only source-backed manual edits can be marked issuer verified. Reward calculations leave capped or merchant-restricted rules out when the open source does not expose enough detail to calculate them safely.
