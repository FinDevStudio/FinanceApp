import { AdminView } from "@/components/admin-view";
import { getAdminData } from "@/lib/admin-data";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function Admin() {
  const viewer = await requireAdmin();
  return <AdminView data={await getAdminData(viewer.id)} />;
}
