import { Cinzel } from "next/font/google";
import { getStageData } from "../_three/data";
import { Vault } from "./vault";

const engraved = Cinzel({ subsets: ["latin"], variable: "--font-vault" });

export const dynamic = "force-dynamic";

export default async function Page() {
  return (
    <div className={engraved.variable}>
      <Vault data={await getStageData()} />
    </div>
  );
}
