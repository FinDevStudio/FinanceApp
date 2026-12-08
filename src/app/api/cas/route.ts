import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { fetchAll } from "@/lib/fetch-all";
import { matchAmfiScheme, type AmfiScheme } from "@/lib/core/cas";
import { identifyCasMetadata, identifyCasSchemes } from "@/lib/cas/parse";
import { CasPdfError, extractCasPdf } from "@/lib/cas/pdf";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = await createClient();
  if (!db) return NextResponse.json({ error: "Portfolio storage is not configured." }, { status: 503 });
  const { data: { user } } = await db.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to view your personal portfolio." }, { status: 401 });
  const { data, error } = await db.from("user_cas_uploads").select("id,created_at,completed_at,provider,statement_date,period_start,period_end,processing_status,reconciliation_status,report").eq("user_id", user.id).order("created_at", { ascending: false }).limit(25);
  if (error) return NextResponse.json({ error: "Could not load statement history." }, { status: 500 });
  return NextResponse.json({ uploads: data ?? [] });
}

export async function POST(request: Request) {
  const db = await createClient();
  if (!db) return NextResponse.json({ error: "Portfolio storage is not configured." }, { status: 503 });
  const { data: { user } } = await db.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to upload a statement." }, { status: 401 });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 20 * 1024 * 1024 + 256 * 1024) return NextResponse.json({ error: "PDF uploads must be no larger than 20 MB." }, { status: 413 });
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "Send a PDF file using multipart form data." }, { status: 400 }); }
  const file = form.get("file"), passwordValue = form.get("password");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF file." }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return NextResponse.json({ error: "PDFs must be no larger than 20 MB." }, { status: 413 });
  const password = typeof passwordValue === "string" ? passwordValue : "";
  if (password.length > 1024) return NextResponse.json({ error: "The supplied PDF password is too long." }, { status: 400 });
  const bytes = Buffer.from(await file.arrayBuffer());
  const digest = createHash("sha256").update(bytes).digest("hex");
  const { data: duplicate } = await db.from("user_cas_uploads").select("id,processing_status").eq("user_id", user.id).eq("document_sha256", digest).maybeSingle();
  if (duplicate) return NextResponse.json({ error: "This statement was already uploaded.", duplicateId: duplicate.id, status: duplicate.processing_status }, { status: 409 });

  let pdf: Awaited<ReturnType<typeof extractCasPdf>>;
  try { pdf = await extractCasPdf(bytes, password); }
  catch (error) {
    if (error instanceof CasPdfError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.code === "too_large" ? 413 : error.code === "password_required" ? 422 : 400 });
    return NextResponse.json({ error: "The statement could not be processed." }, { status: 400 });
  } finally {
    // Drop references as soon as extraction finishes; neither file nor password is persisted.
    bytes.fill(0);
  }

  let rows: any[];
  try { rows = await fetchAll<any>((start, end) => db.from("mutual_fund_schemes").select("id,scheme_code,scheme_name,plan_type,option_type,isin_growth,isin_dividend_payout,isin_dividend_reinvestment,amc_id,amcs(name)").range(start, end)); }
  catch { return NextResponse.json({ error: "Could not read the AMFI scheme master." }, { status: 503 }); }
  const candidates: AmfiScheme[] = (rows ?? []).flatMap((row: any) => [
    [row.isin_growth, "Growth"], [row.isin_dividend_payout, row.option_type === "IDCW" ? "IDCW" : "IDCW Payout"], [row.isin_dividend_reinvestment, "IDCW Reinvestment"],
  ].filter(([isin]) => typeof isin === "string" && isin).map(([isin, option]) => ({ id: String(row.id), code: String(row.scheme_code), name: row.scheme_name, amc: row.amcs?.name ?? null, isin: String(isin), plan: row.plan_type, option: String(option) })));
  const identity = identifyCasSchemes(pdf.text, candidates);
  const metadata = identifyCasMetadata(pdf.provider);
  const matchedCount = identity.schemes.filter(s => s.status === "matched").length;
  const warnings = [
    ...(!matchedCount ? ["No exact AMFI ISIN matches were found."] : []),
    ...(identity.unmatchedIsins ? [`${identity.unmatchedIsins} ISIN occurrence(s) need review.`] : []),
    "Unit balances, transactions, NAV valuations, folios and XIRR have not been parsed. This upload is not a complete portfolio valuation.",
    ...(pdf.scannedPages.length ? [`Scanned or text-empty pages need OCR: ${pdf.scannedPages.join(", ")}.`] : []),
  ];
  const report = { version: 1, pageCount: pdf.pageCount, textCharacters: pdf.textCharacters, metadata, schemes: identity.schemes.map(s => ({ isin: s.isin, originalSchemeName: s.originalSchemeName, status: s.status, scheme: s.scheme })), warnings };
  const status = warnings.length ? "completed_with_warnings" : "completed";
  const { data: upload, error: insertError } = await db.from("user_cas_uploads").insert({
    user_id: user.id, document_sha256: digest, provider: pdf.provider, processing_status: status, completed_at: new Date().toISOString(), reconciliation_status: "unavailable", report,
  }).select("id,created_at,provider,processing_status,reconciliation_status,report").single();
  if (insertError) return NextResponse.json({ error: "Could not save the private processing report. The PDF itself was discarded." }, { status: 500 });
  const identities = identity.schemes.map(s => ({
    user_id: user.id,
    cas_upload_id: upload.id,
    extracted_scheme_name: s.originalSchemeName,
    scheme_id: s.scheme?.id ?? null,
    scheme_code: s.scheme?.code && /^\d+$/.test(s.scheme.code) ? Number(s.scheme.code) : null,
    match_status: s.status,
    match_candidates: s.scheme ? [s.scheme] : [],
    metadata: { source: "cas_identity_parser", identity_only: true, isin: s.isin },
  }));
  if (identities.length) {
    const { error: holdingsError } = await db.from("user_portfolio_holdings").insert(identities);
    if (holdingsError) {
      await db.from("user_cas_uploads").delete().eq("id", upload.id).eq("user_id", user.id);
      return NextResponse.json({ error: "Could not save private scheme identities; the incomplete report was removed." }, { status: 500 });
    }
  }
  return NextResponse.json({ upload }, { status: warnings.length ? 202 : 201 });
}

export async function DELETE(request: Request) {
  const db = await createClient();
  if (!db) return NextResponse.json({ error: "Portfolio storage is not configured." }, { status: 503 });
  const { data: { user } } = await db.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in to delete portfolio data." }, { status: 401 });
  const params = new URL(request.url).searchParams;
  if (params.get("clear") === "visit") {
    const { error } = await db.from("user_cas_uploads").delete().eq("user_id", user.id);
    if (error) return NextResponse.json({ error: "Could not clear the previous statement data." }, { status: 500 });
    return NextResponse.json({ cleared: true });
  }
  const id = params.get("id");
  if (!id) return NextResponse.json({ error: "Select a statement to delete." }, { status: 400 });
  const { error } = await db.from("user_cas_uploads").delete().eq("id", id).eq("user_id", user.id);
  if (error) return NextResponse.json({ error: "Could not delete this statement." }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
