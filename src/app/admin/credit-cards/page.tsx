import { PageShell } from "@/components/page-shell";
import { requireAdmin } from "@/lib/auth";
import { CreditCardAdminEditor } from "./editor";

export const dynamic = "force-dynamic";
export default async function AdminCreditCardsPage() {
  await requireAdmin();
  return <PageShell title="Credit card data" intro="Review imported facts, maintain issuer sources and edit published card records."><CreditCardAdminEditor /></PageShell>;
}
