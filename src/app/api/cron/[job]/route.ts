import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { JOBS, runJob, type JobName } from "@/lib/jobs/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 150;

function allowed(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

async function handle(request: NextRequest, { params }: { params: Promise<{ job: string }> }) {
  if (!allowed(request)) return NextResponse.json({ error: "Not allowed. Send the CRON_SECRET." }, { status: 401 });
  const { job } = await params;
  if (!Object.hasOwn(JOBS, job)) return NextResponse.json({ error: "Unknown job" }, { status: 404 });
  const dry = request.nextUrl.searchParams.get("dry") === "1";
  try {
    return NextResponse.json({ job, dry, ...(await runJob(job as JobName, dry)) });
  } catch (error) {
    return NextResponse.json({ job, dry, error: error instanceof Error ? error.message : "Job failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
