/** Every outside data source is called from here, so one can be swapped without touching the rest. */
export const AMFI_URL = "https://portal.amfiindia.com/spages/NAVAll.txt";
const AGENT = { "user-agent": "Fundscope/1.0" };

async function get(url: string, init: RequestInit & { next?: { revalidate: number } } = {}) {
  const response = await fetch(url, { ...init, headers: { ...AGENT, ...init.headers }, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response;
}

/** AMFI: the official price of every fund, in one file. */
export const fetchNavFile = async () => (await get(AMFI_URL, { cache: "no-store" })).text();

/** gold-api.com: international spot price. Its terms allow commercial use. */
export async function fetchGoldSpot() {
  const body = await (await get("https://api.gold-api.com/price/XAU/INR", { cache: "no-store" })).json();
  if (body.currency !== "INR" || typeof body.price !== "number" || !body.updatedAt) throw new Error("gold-api.com sent an unexpected reply");
  return { spot: body.price as number, updatedAt: body.updatedAt as string };
}

/** mfapi.in: a fund's full price history. `revalidate` lets pages reuse a recent copy. */
export async function fetchHistory(schemeCode: number, revalidate?: number) {
  const response = await get(`https://api.mfapi.in/mf/${schemeCode}`, revalidate ? { next: { revalidate } } : { cache: "no-store" });
  const body = (await response.json()) as { data?: { date: string; nav: string }[] };
  const points: { date: string; nav: number }[] = [];
  for (const row of body.data ?? []) {
    const [d, m, y] = row.date.split("-");
    const nav = Number(row.nav);
    if (y && Number.isFinite(nav) && nav > 0) points.push({ date: `${y}-${m}-${d}`, nav });
  }
  return points.sort((a, b) => a.date.localeCompare(b.date));
}

/** ipoalerts.in: one page of IPOs. The free plan returns one IPO per request. */
export async function fetchIpoPage(status: "open" | "upcoming", page: number, key: string) {
  const response = await get(`https://api.ipoalerts.in/ipos?status=${status}&page=${page}&limit=1`, { cache: "no-store", headers: { "x-api-key": key } });
  return (await response.json()) as { meta?: { totalPages?: number }; ipos?: import("@/lib/core/ipo").IpoApiItem[] };
}
