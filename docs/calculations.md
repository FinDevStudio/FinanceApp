# Calculation methods

## Portfolio overlap

For fund pair A/B and stock `s`, let `w(A,s)` and `w(B,s)` be each fund's latest stored AMFI-disclosed portfolio weight in percent. Pairwise overlap is `Σ min(w(A,s), w(B,s))` over common underlying security ISINs. The reporting date is shown per scheme and may differ. Values are not inferred from NAV or market prices. Combined weights are not household allocation weights.

Rows without ISINs are excluded from overlap; rows explicitly identified as non-equity are also excluded. Missing and stale scheme snapshots are shown in the response and UI. Corporate action adjustments and different share-count bases are not implemented.

## Multi-fund overlap and diversification score

The multi-fund view assumes equal allocation to each selected fund because the user has not entered holding amounts. For each stock, comparison exposure is the mean of its fund weights across all selected funds (a missing position contributes zero). Duplicated exposure for a stock is that mean exposure minus the largest single-fund contribution to the mean, floored at zero. Total duplicated exposure is the sum across stocks. The diversification score is `100 × (1 - duplicated exposure / mean equity exposure)`, bounded to 0–100. It describes duplicated stock exposure only; it is not a measure of investment quality, risk, or an investor's real portfolio. Pairwise comparisons continue to use the smaller reported weight for every shared ISIN and must not be averaged to derive the multi-fund score.

Sector weights use the disclosure's industry/sector labels and the same equal-fund averaging. Missing sector labels are grouped as Unclassified. Holdings from one local disclosure file share its reporting month; the UI shows that month. AMFI scheme-code variants are not individually joined to these local fund-house portfolios yet; the source dataset combines all mapped codes for a fund-house portfolio. Accordingly, same-strategy variant warnings are only shown when selected portfolios' reported equity weights match within 0.02 percentage points per ISIN.

## Portfolio visualizer, historical series, and simulator

For user-entered fund allocation weights `a_i`, the visualizer normalizes the weights to sum to one. A stock or sector's combined portfolio weight is `sum(a_i × fund_weight_i)` using positive equity weights and ISIN matches. The selected AMFI scheme code is used for NAV history lookup; local holdings remain the matched monthly fund-house portfolio. Portfolio NAV history uses only exact dates present for every selected scheme, normalizes each scheme to 100 on the first common observation, then computes the allocation-weighted index. It does not forward-fill missing dates or extend values before a scheme's inception. Daily volatility uses annualized standard deviation of per-calendar-day returns on observations no more than five days apart; the maximum drawdown is measured from the running high. One-year rolling return requires 253 common observations. The Max view uses all stored NAV observations available for every selected scheme. Benchmark comparison is omitted because scheme benchmark names are not joined to reliable benchmark NAV series.

The simulator converts an assumed effective annual rate `R` to a monthly rate `(1 + R)^(1/12) - 1`. A lump sum is invested at the beginning of month one. Each SIP installment is also added at the beginning of its month, then compounded for that month. Future scenarios are hypothetical inputs, not forecasts. Portfolio concentration alerts use normalized user allocations and fixed review thresholds: 10% per stock, 25% per sector, 25% pairwise overlap, 65% average overlap for limited incremental diversification, and 50% allocation per fund. Disclosure age is measured from the month-end date and flagged after 45 days. These thresholds are review prompts, not risk standards or investment advice.

## Direct vs Regular estimate

Each monthly contribution is added at the start of a month, compounded at `(1 + gross annual return)^(1/12) - 1`, and an estimated monthly cost is deducted using `expense ratio / 12` on the projected balance. Existing investment uses the same monthly return and fee assumption. Monthly expense charges are accumulated as an estimate. The Direct vs Regular wealth difference is labeled cost-related; it is not treated as distributor commission. Tax, exit load, changing TERs, cash flows, and actual day-level expense accrual are excluded.

## Rolling NAV metrics

Rolling horizons use 252 observed NAV records for each year and annualize the result. Volatility is the sample standard deviation of observed daily NAV returns multiplied by `sqrt(252)`. Maximum drawdown is the peak-to-trough loss in the observed NAV series. The historical window begins at the first ingested record. Benchmark-relative metrics and downside protection score are not calculated without matched benchmark history.

## Activity changes

Events compare each imported scheme snapshot with that scheme's previous available imported snapshot. Quantity percentage change is `(current quantity - prior quantity) / prior quantity × 100` when both quantities are reported. Weight change is reported in percentage points (`current portfolio weight - prior portfolio weight`). Significant position change is flagged at an absolute weight move of at least 1 percentage point or an absolute quantity move of at least 20%. This is an operational threshold, not an investment signal. Corporate actions are not adjusted, so share quantities across splits/bonuses may not be comparable.

## CAS parsing and personal portfolio groundwork

The CAS route extracts PDF text in memory, recognizes provider labels, and confirms scheme identity only by exact AMFI ISIN. Fuzzy candidates are never auto-confirmed. The current parser does not parse folios, balances, NAVs, or transactions; it stores a warning report and must not be used as a personal valuation. The PDF and password are not persisted. Scanned pages are identified and reported, not OCR'd.

When complete transaction input is available, unit reconciliation uses `opening units + purchases + switch-ins + bonus/reinvestment units - redemptions - switch-outs`; unsupported or unitless transaction rows are excluded and prevent a reconciled status. XIRR uses dated cash flows and actual elapsed days divided by 365, solved by bisection in the supported rate interval. Missing valuation or incomplete cash flows return `null`, never an assumed value. These calculation helpers are tested independently but are not yet connected to CAS statements.
