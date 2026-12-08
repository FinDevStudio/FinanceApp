import { Bodoni_Moda } from "next/font/google";
import { getConceptData } from "../_lib/data";
import { Molten } from "./molten";

const serif = Bodoni_Moda({ subsets: ["latin"], variable: "--font-molten" });

export const dynamic = "force-dynamic";

export default async function Page() {
  return (
    <div className={serif.variable}>
      <Molten data={await getConceptData()} />
    </div>
  );
}
