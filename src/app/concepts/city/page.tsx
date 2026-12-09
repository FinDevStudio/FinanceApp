import { Big_Shoulders } from "next/font/google";
import { getStageData } from "../_three/data";
import { City } from "./city";

const display = Big_Shoulders({ subsets: ["latin"], variable: "--font-city", adjustFontFallback: false });

export const dynamic = "force-dynamic";

export default async function Page() {
  return (
    <div className={display.variable}>
      <City data={await getStageData()} />
    </div>
  );
}
