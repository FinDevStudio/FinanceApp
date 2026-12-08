import { getConceptData } from "../_lib/data";
import { Pop } from "./pop";

export const dynamic = "force-dynamic";

export default async function Page() {
  return <Pop data={await getConceptData()} />;
}
