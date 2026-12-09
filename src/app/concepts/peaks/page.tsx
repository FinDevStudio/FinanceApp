import { Archivo } from "next/font/google";
import { getConceptData } from "../_lib/data";
import { getPeakFunds } from "./funds";
import { Peaks } from "./peaks";

// The width axis lets headlines stretch as they arrive.
const sans = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-peaks" });

export const dynamic = "force-dynamic";

export default async function Page() {
  const [data, funds] = await Promise.all([getConceptData(), getPeakFunds()]);
  return (
    <div className={sans.variable}>
      <Peaks data={data} funds={funds} />
    </div>
  );
}
