/** Parser for AMFI's daily NAVAll.txt. No imports, so it can be tested on its own. */
export type NavRow = {
  scheme_code: number;
  scheme_name: string;
  amc_name: string | null;
  scheme_type: string | null;
  category: string | null;
  plan_type: "Direct" | "Regular" | null;
  option_type: "Growth" | "IDCW" | null;
  isin_growth: string | null;
  isin_dividend_payout: string | null;
  isin_dividend_reinvestment: string | null;
  nav: number;
  nav_date: string;
  /** Daily history is kept for these, so the database stays small. */
  track_history: boolean;
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "07-Dec-2026" becomes "2026-12-07". */
export function isoDate(text: string): string | null {
  const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const month = MONTHS.indexOf(match[2].toLowerCase()) + 1;
  if (!month) return null;
  return `${match[3]}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

export const isGoldScheme = (name: string) => /\bgold\b/i.test(name);

export function parseNavAll(text: string): NavRow[] {
  const rows: NavRow[] = [];
  let amc: string | null = null;
  let schemeType: string | null = null;
  let category: string | null = null;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    if (!line.includes(";")) {
      const heading = /Schemes?\s*\((.*)\)$/.exec(line);
      if (heading) {
        const [first, ...rest] = heading[1].trim().split(" - ");
        schemeType = rest.length ? first : null;
        category = rest.length ? rest.join(" - ") : first || null;
      } else if (/^[A-Za-z0-9&.,'() /-]+ Mutual Fund( \([A-Z]+\))?$/i.test(line)) {
        // Headings may start with a digit ("360 ONE Mutual Fund") or carry a suffix ("(IDF)").
        amc = line;
      }
      continue;
    }

    const parts = line.split(";").map((p) => p.trim());
    if (!/^\d+$/.test(parts[0]) || parts.length < 6) continue;
    // Current layout: code;isin;isin;name;plan;option;nav;date. Older: code;isin;isin;name;nav;date.
    const wide = parts.length >= 8;
    const [code, isinA, isinB, name] = parts;
    const planText = wide ? parts[4].toLowerCase() : "";
    const optionText = wide ? parts[5].toLowerCase() : "";
    const nav = Number(wide ? parts[6] : parts[4]);
    const date = isoDate(wide ? parts[7] : parts[5]);
    if (!name || !date || !Number.isFinite(nav) || nav <= 0) continue;

    const option = /idcw|dividend|payout|reinvest/.test(optionText) ? "IDCW" : optionText.includes("growth") ? "Growth" : null;
    const primary = isinA && isinA !== "-" ? isinA : null;
    rows.push({
      scheme_code: Number(code),
      scheme_name: name,
      amc_name: amc,
      scheme_type: schemeType,
      category,
      plan_type: planText.includes("direct") ? "Direct" : planText.includes("regular") ? "Regular" : null,
      option_type: option,
      isin_growth: option === "Growth" ? primary : null,
      isin_dividend_payout: option === "IDCW" ? primary : null,
      isin_dividend_reinvestment: isinB && isinB !== "-" ? isinB : null,
      nav,
      nav_date: date,
      track_history: isGoldScheme(name),
    });
  }
  // The same code can appear twice; keep the newest price.
  const newest = new Map<number, NavRow>();
  for (const row of rows) {
    const seen = newest.get(row.scheme_code);
    if (!seen || row.nav_date >= seen.nav_date) newest.set(row.scheme_code, row);
  }
  return [...newest.values()];
}
