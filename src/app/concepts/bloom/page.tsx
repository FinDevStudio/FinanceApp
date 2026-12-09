import { Fraunces } from "next/font/google";
import { stage } from "@/lib/core/ipo";
import { day } from "@/lib/format";
import { getGold, getIpos } from "@/lib/market";
import { getAllFiveYears } from "../peaks/funds";
import { Bloom } from "./bloom";
import { getTreeHistory } from "./data";
import { readDays } from "./tree";

const serif = Fraunces({ subsets: ["latin"], axes: ["SOFT", "WONK", "opsz"], variable: "--font-bloom" });

export const dynamic = "force-dynamic";

const FIRST = { code: "120716", name: "UTI Nifty 50 Index Fund" };

/** A small tree needs only every fifth day, each keeping the colour the daily prices gave it. */
async function getForest() {
  return (await getAllFiveYears()).map((fund) => {
    const days = readDays(fund);
    const kept = (_: unknown, i: number) => i % 5 === 0 || i === days.length - 1;
    return { code: fund.code, name: fund.name, high: fund.high, dates: fund.dates.filter(kept), values: fund.values.filter(kept), kinds: days.filter(kept).map((d) => d.kind) };
  });
}

export default async function Page() {
  const [history, forest, gold, { ipos }] = await Promise.all([
    getTreeHistory(Number(FIRST.code)).catch(() => null),
    getForest(),
    getGold(),
    getIpos(),
  ]);
  const soon = ipos
    .flatMap((ipo) => {
      const where = stage(ipo);
      if (where === "open") return [{ name: ipo.name, note: ipo.close_date ? `Open, closes ${day(ipo.close_date, false)}` : "Open now", when: ipo.close_date ?? "" }];
      if (where === "upcoming" && ipo.open_date) return [{ name: ipo.name, note: `Opens ${day(ipo.open_date, false)}`, when: ipo.open_date }];
      return [];
    })
    .sort((a, b) => a.when.localeCompare(b.when))
    .slice(0, 3)
    .map(({ name, note }) => ({ name, note }));

  return (
    <div className={serif.variable}>
      <Bloom
        first={history ? { ...FIRST, ...history } : forest[0] ?? null}
        forest={forest}
        gold={gold.latest ? { price24: gold.latest.price_24k, price22: gold.latest.price_22k, at: gold.latest.captured_at } : null}
        ipos={soon}
      />
    </div>
  );
}
