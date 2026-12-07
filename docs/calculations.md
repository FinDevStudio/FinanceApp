# Calculation methods

## Portfolio overlap

For fund pair A/B and stock `s`, let `w(A,s)` and `w(B,s)` be each fund's latest stored AMFI-disclosed portfolio weight in percent. Pairwise overlap is `Σ min(w(A,s), w(B,s))` over common underlying security ISINs. The reporting date is shown per scheme and may differ. Values are not inferred from NAV or market prices. Combined weights are not household allocation weights.

Rows without ISINs are excluded from overlap; rows explicitly identified as non-equity are also excluded. Missing and stale scheme snapshots are shown in the response and UI. Corporate action adjustments and different share-count bases are not implemented.

## Direct vs Regular estimate

Each monthly contribution is added at the start of a month, compounded at `(1 + gross annual return)^(1/12) - 1`, and an estimated monthly cost is deducted using `expense ratio / 12` on the projected balance. Existing investment uses the same monthly return and fee assumption. Monthly expense charges are accumulated as an estimate. The Direct vs Regular wealth difference is labeled cost-related; it is not treated as distributor commission. Tax, exit load, changing TERs, cash flows, and actual day-level expense accrual are excluded.

## Rolling NAV metrics

Rolling horizons use 252 observed NAV records for each year and annualize the result. Volatility is the sample standard deviation of observed daily NAV returns multiplied by `sqrt(252)`. Maximum drawdown is the peak-to-trough loss in the observed NAV series. The historical window begins at the first ingested record. Benchmark-relative metrics and downside protection score are not calculated without matched benchmark history.

## Activity changes

Events compare each imported scheme snapshot with that scheme's previous available imported snapshot. Quantity percentage change is `(current quantity - prior quantity) / prior quantity × 100` when both quantities are reported. Weight change is reported in percentage points (`current portfolio weight - prior portfolio weight`). Significant position change is flagged at an absolute weight move of at least 1 percentage point or an absolute quantity move of at least 20%. This is an operational threshold, not an investment signal. Corporate actions are not adjusted, so share quantities across splits/bonuses may not be comparable.
