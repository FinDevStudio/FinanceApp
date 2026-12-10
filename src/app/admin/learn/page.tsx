import { LearnEditor } from "@/app/admin/learn/editor";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AdminLearn() {
  await requireAdmin();
  return <LearnEditor />;
}
