import { Rozha_One } from "next/font/google";
import { getStageData } from "../_three/data";
import { Rupee } from "./rupee";

const display = Rozha_One({ subsets: ["latin"], weight: "400", variable: "--font-rupee" });

export const dynamic = "force-dynamic";

export default async function Page() {
  return (
    <div className={display.variable}>
      <Rupee data={await getStageData()} />
    </div>
  );
}
