import { Knewave } from "next/font/google";
import { getConceptData } from "../_lib/data";
import { getFiveYears, getPeakFunds } from "../peaks/funds";
import { Mint } from "./mint";

const brush = Knewave({ subsets: ["latin"], weight: "400", variable: "--font-brush" });

export const dynamic = "force-dynamic";

const STACK_FUND = "120716";

/** The last price of every third month, so five years make about 21 stacks. */
async function quarters() {
  const history = await getFiveYears(STACK_FUND);
  if (!history) return [];
  const last = history.dates.length - 1;
  return history.dates
    .map((date, i) => ({ date, value: history.values[i] }))
    .filter((p, i) => i === 0 || i === last || (p.date.slice(0, 7) !== history.dates[i + 1].slice(0, 7) && Number(p.date.slice(5, 7)) % 3 === 0));
}

export default async function Page() {
  const [data, funds, stacks] = await Promise.all([getConceptData(), getPeakFunds(), quarters()]);
  return (
    <div className={brush.variable}>
      <Mint data={data} funds={funds} stacks={stacks} stackName={funds.find((f) => f.code === STACK_FUND)?.name ?? ""} />
    </div>
  );
}
