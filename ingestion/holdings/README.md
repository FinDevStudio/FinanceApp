# Fund holdings

Reads what each fund holds from the fund houses' monthly portfolio files, for the overlap feature.

```bash
npm run holdings              # last month
npm run holdings -- 2026-10   # a chosen month
```

Result: `work/out/<month>.json`. The `work/` folder is not committed.

To publish a parsed snapshot to the shared database, apply the Supabase migrations and run `npm run holdings:publish -- YYYY-MM`. This uses `SUPABASE_SERVICE_ROLE_KEY` on the server-side CLI, maps AMFI scheme codes and security ISINs, and refuses to replace a newer saved month. The public overlap page reads these shared rows. When Supabase has no holdings rows, a local snapshot is still used for development.

- **Automatic:** set `LOCAL_SCHEDULER=on` and `HOLDINGS_AUTO=on` in `.env`. It then runs daily from the 2nd to the 16th while the app is running.
- **By hand:** 11 fund houses. HDFC, Tata, Edelweiss and WhiteOak refuse automated requests; Nippon India, Mirae, Baroda BNP Paribas, Canara Robeco, Bajaj Finserv and The Wealth Company disallow robots; Mahindra Manulife asks for a disclaimer to be confirmed. Put their files in `work/raw/<month>/<fund house id>/` and run `npm run holdings -- <month> --offline`. Ids are in `vendor/fund-houses.json`.
- **Rules:** the script identifies itself, follows robots.txt and stops at a refusal. Keep it that way. Read each fund house's terms of use before a commercial launch.
- **Credit:** `vendor/` is MIT licensed code from capital-friends-india-mf-data. Keep `vendor/LICENSE` with it. Two changes, both in `vendor/src/core.js`: the script's name, and "Future" inside a company's name no longer marks it as a futures contract.

**See it:** run `npm run dev` and open http://localhost:3000/overlap. The page reads the newest file in `work/out/`.

The importer currently publishes the newest holdings snapshot only. Historical disclosure snapshots are not retained in the public overlap store. The calculation is in `src/lib/core/overlap.ts`.

## Test on 8 December 2026 (October data)

- 38 fund houses fetched automatically: 1,482 portfolios, 5,839 of 8,871 live fund codes (66%).
- Not covered: 11 by hand (29%), 7 where the script failed (4%, mostly Sundaram and JM Financial), small gaps elsewhere (1%).
- 1,438 portfolios compared with the downloaded files: no share missing or with a wrong weight. AMFI code matching was not checked.
- A few holdings have no usable ISIN, so overlap skips them.
- SBI Nifty 50 ETF against SBI Nifty Index Fund: 99.9% overlap, as expected for the same index.
