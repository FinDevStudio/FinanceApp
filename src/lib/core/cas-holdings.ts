/** Reads balances from a CAS text layer. Handles the CAMS/KFintech "detailed" and "summary" layouts. */
import { calculateXirr, classifyCasTransaction, type CasTransactionType } from "./cas.ts";

export type CasTxn = { date: string; type: CasTransactionType; amount: number; units: number };
export type CasHolding = {
  isin: string; folio: string | null; units: number; nav: number; navDate: string; value: number;
  cost: number | null; opening: number | null; transactions: CasTxn[];
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE = "\\d{1,2}-[A-Za-z]{3}-\\d{4}";
const NUM = "\\(?-?[\\d,]+(?:\\.\\d+)?\\)?";

export function casDate(text: string) {
  const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(text.trim());
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
  return m && month >= 0 ? `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

/** "(1,234.50)" is negative in statements. */
const amountOf = (text: string) => {
  const n = Number(text.replace(/[(),]/g, ""));
  return text.startsWith("(") ? -n : n;
};

/** A figure is only believed when units times NAV agrees with the stated value. */
const agrees = (units: number, nav: number, value: number) => Math.abs(units * nav - value) <= Math.max(1, value * 0.005);

/** Keeps the last four characters, so folios can be told apart without storing the number. */
export const maskFolio = (folio: string) => `••••${folio.replace(/[^A-Za-z0-9]/g, "").slice(-4)}`;

function detailed(text: string): CasHolding[] {
  const found: CasHolding[] = [];
  let folio: string | null = null, isin: string | null = null, opening: number | null = null, txns: CasTxn[] = [];
  let tail = "";
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = /Folio\s*No\s*[:.]?\s*([A-Za-z0-9]+(?:\s*\/\s*\d+)?)/i.exec(line);
    if (f) folio = maskFolio(f[1]);
    const code = /ISIN\s*:?\s*(IN[A-Z0-9]{10})/i.exec(line);
    if (code) { isin = code[1].toUpperCase(); opening = null; txns = []; }
    const o = new RegExp(`Opening Unit Balance\\s*:?\\s*(${NUM})`, "i").exec(line);
    if (o) opening = amountOf(o[1]);
    // date, description, amount, units, price, running balance
    const t = new RegExp(`^(${DATE})\\s+(.+?)\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})\\s+(${NUM})$`).exec(line.trim());
    if (t && isin) {
      const date = casDate(t[1]);
      if (date) txns.push({ date, type: classifyCasTransaction(t[2]), amount: amountOf(t[3]), units: amountOf(t[4]) });
    }
    if (!/Closing Unit Balance/i.test(line) || !isin) continue;
    // The closing figures may wrap over the next lines.
    tail = [line, lines[i + 1] ?? "", lines[i + 2] ?? ""].join(" ");
    const units = new RegExp(`Closing Unit Balance\\s*:?\\s*(${NUM})`, "i").exec(tail);
    const nav = new RegExp(`NAV on (${DATE})\\s*:?\\s*(?:INR|Rs\\.?|₹)?\\s*(${NUM})`, "i").exec(tail);
    const value = new RegExp(`(?:Valuation|Market Value) on ${DATE}\\s*:?\\s*(?:INR|Rs\\.?|₹)?\\s*(${NUM})`, "i").exec(tail);
    const cost = new RegExp(`(?:Total )?Cost Value\\s*:?\\s*(?:INR|Rs\\.?|₹)?\\s*(${NUM})`, "i").exec(tail);
    const navDate = nav ? casDate(nav[1]) : null;
    if (units && nav && value && navDate && agrees(amountOf(units[1]), amountOf(nav[2]), amountOf(value[1]))) {
      found.push({ isin, folio, units: amountOf(units[1]), nav: amountOf(nav[2]), navDate, value: amountOf(value[1]), cost: cost ? amountOf(cost[1]) : null, opening, transactions: txns });
    }
    isin = null; opening = null; txns = [];
  }
  return found;
}

function summary(text: string): CasHolding[] {
  const found: CasHolding[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const code = /\b(IN[A-Z0-9]{10})\b/.exec(lines[i]);
    if (!code) continue;
    // A long scheme name can push the figures onto the next line, but never onto the next fund's.
    const next = lines[i + 1] && !/\bIN[A-Z0-9]{10}\b/.test(lines[i + 1]) ? ` ${lines[i + 1]}` : "";
    const row = new RegExp(`(?:(${NUM})\\s+)?(${NUM})\\s+(${DATE})\\s+(${NUM})\\s+(${NUM})`).exec(lines[i] + next);
    const navDate = row ? casDate(row[3]) : null;
    if (!row || !navDate) continue;
    // The columns are "units, date, NAV, value", with cost value before or after them.
    const units = amountOf(row[2]), nav = amountOf(row[4]), value = amountOf(row[5]);
    if (!agrees(units, nav, value)) continue;
    const folio = /^\s*(\d{4,}(?:\s*\/\s*\d+)?)/.exec(lines[i]);
    found.push({ isin: code[1], folio: folio ? maskFolio(folio[1]) : null, units, nav, navDate, value, cost: row[1] ? amountOf(row[1]) : null, opening: null, transactions: [] });
  }
  return found;
}

export function parseCasHoldings(text: string) {
  const full = detailed(text);
  const holdings = full.length ? full : summary(text);
  const statementDate = holdings.map((h) => h.navDate).sort().at(-1) ?? null;
  return { layout: full.length ? "detailed" as const : holdings.length ? "summary" as const : null, holdings, statementDate };
}

/** Money put in and taken out, only when every unit held is explained by the rows read. */
export function casCashFlows(holding: CasHolding) {
  if (holding.opening !== 0 || !holding.transactions.length) return null;
  const units = holding.transactions.reduce((sum, t) => sum + t.units, 0);
  if (Math.abs(units - holding.units) > 0.01) return null;
  // Reinvested dividends and bonus units move no money. A purchase is money out.
  return holding.transactions
    .filter((t) => t.type !== "dividend_reinvestment" && t.type !== "bonus")
    .map((t) => ({ date: t.date, amount: -t.amount }));
}

export function casTotals(holdings: CasHolding[]) {
  const value = holdings.reduce((s, h) => s + h.value, 0);
  const costed = holdings.filter((h) => h.cost !== null);
  const cost = costed.length === holdings.length && holdings.length ? costed.reduce((s, h) => s + h.cost!, 0) : null;
  const flows = holdings.map(casCashFlows);
  const date = holdings.map((h) => h.navDate).sort().at(-1) ?? null;
  const rate = date && holdings.length && flows.every((f) => f !== null) ? calculateXirr([...flows.flatMap((f) => f!), { date, amount: value }]) : null;
  return { value, cost, gain: cost === null ? null : value - cost, returnPercent: cost ? ((value - cost) / cost) * 100 : null, xirrPercent: rate === null ? null : rate * 100 };
}
