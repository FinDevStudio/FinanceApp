import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_JOBS } from "@/lib/admin-data";
import { getViewer } from "@/lib/auth";
import { runJob } from "@/lib/jobs/run";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  if (!(await getViewer())?.isAdmin) return NextResponse.json({ error: "Only an admin can run updates." }, { status: 403 });
  const { job } = (await request.json().catch(() => ({}))) as { job?: string };
  const known = ADMIN_JOBS.find(([name]) => name === job);
  if (!known) return NextResponse.json({ error: "Unknown update." }, { status: 404 });
  try {
    return NextResponse.json(await runJob(known[0], false));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "The update failed." }, { status: 500 });
  }
}
