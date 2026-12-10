import { redirect } from "next/navigation";

/** Gold funds now live on the gold page. */
export default function GoldFunds() {
  redirect("/gold#funds");
}
