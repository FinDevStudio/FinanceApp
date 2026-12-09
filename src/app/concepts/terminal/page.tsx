import { Bricolage_Grotesque } from "next/font/google";
import { getStageData } from "../_three/data";
import { Terminal } from "./terminal";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-terminal" });

export const dynamic = "force-dynamic";

export default async function Page() {
  return (
    <div className={display.variable}>
      <Terminal data={await getStageData()} />
    </div>
  );
}
