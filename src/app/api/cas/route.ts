import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import type { AmfiScheme } from "@/lib/core/cas";
import { casCashFlows, casTotals, parseCasHoldings } from "@/lib/core/cas-holdings";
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

  // Only the schemes whose ISINs appear in the statement are read from the master list.
  const found = [...new Set((pdf.text.match(/\bIN[A-Z0-9]{10}\b/gi) ?? []).map(isin => isin.toUpperCase()))];
  const columns = "id,scheme_code,scheme_name,plan_type,option_type,category,isin_growth,isin_dividend_payout,isin_dividend_reinvestment,amc_id,amcs(name)";
  const rows: any[] = [];
  for (let i = 0; i < found.length; i += 100) {
    const list = found.slice(i, i + 100).join(",");
    const { data, error } = await db.from("mutual_fund_schemes").select(columns).or(`isin_growth.in.(${list}),isin_dividend_payout.in.(${list}),isin_dividend_reinvestment.in.(${list})`);
    if (error) return NextResponse.json({ error: "Could not read the AMFI scheme master." }, { status: 503 });
    rows.push(...(data ?? []));
  }
  const candidates: AmfiScheme[] = [...new Map(rows.map(row => [row.id, row])).values()].flatMap((row: any) => [
    [row.isin_growth, "Growth"], [row.isin_dividend_payout, row.option_type === "IDCW" ? "IDCW" : "IDCW Payout"], [row.isin_dividend_reinvestment, "IDCW Reinvestment"],
  ].filter(([isin]) => typeof isin === "string" && isin).map(([isin, option]) => ({ id: String(row.id), code: String(row.scheme_code), name: row.scheme_name, amc: row.amcs?.name ?? null, isin: String(isin), plan: row.plan_type, option: String(option) })));
  const identity = identifyCasSchemes(pdf.text, candidates);
  const parsed = parseCasHoldings(pdf.text);
  const byIsin = new Map(identity.schemes.map(s => [s.isin, s.scheme]));
  const categories = new Map(rows.map((row: any) => [String(row.id), row.category as string | null]));
  const holdings = parsed.holdings.filter(h => h.units > 0).map(h => {
    const scheme = byIsin.get(h.isin) ?? null;
    return { isin: h.isin, folio: h.folio, units: h.units, nav: h.nav, navDate: h.navDate, value: h.value, cost: h.cost,
      name: scheme?.name ?? "Scheme not matched", amc: scheme?.amc ?? null, code: scheme?.code ?? null,
      category: (scheme?.id && categories.get(scheme.id)) || null, xirrPercent: casCashFlows(h) ? casTotals([h]).xirrPercent : null };
  });
  // Transactions are used only to work out returns here; they are not kept.
  const totals = casTotals(parsed.holdings.filter(h => h.units > 0));
  const metadata = { ...identifyCasMetadata(pdf.provider), statementDate: parsed.statementDate, layout: parsed.layout };
  const matchedCount = identity.schemes.filter(s => s.status === "matched").length;
  const unread = identity.schemes.length - new Set(parsed.holdings.map(h => h.isin)).size;
  const warnings = [
    ...(!matchedCount ? ["No exact AMFI ISIN matches were found."] : []),
    ...(identity.unmatchedIsins ? [`${identity.unmatchedIsins} ISIN occurrence(s) need review.`] : []),
    ...(!parsed.layout ? ["No unit balances could be read from this statement's layout, so no value is shown."] : []),
    ...(parsed.layout && unread > 0 ? [`Balances for ${unread} scheme(s) could not be checked and are left out of the totals.`] : []),
    ...(parsed.layout === "summary" ? ["A summary statement has no transactions, so XIRR needs the detailed statement."] : []),
    ...(parsed.layout === "detailed" && totals.xirrPercent === null && holdings.length ? ["XIRR needs a detailed statement that starts from your first investment."] : []),
    ...(pdf.scannedPages.length ? [`Scanned or text-empty pages need OCR: ${pdf.scannedPages.join(", ")}.`] : []),
  ];
  const report = { version: 2, pageCount: pdf.pageCount, textCharacters: pdf.textCharacters, metadata, holdings, totals: holdings.length ? totals : null, schemes: identity.schemes.map(s => ({ isin: s.isin, originalSchemeName: s.originalSchemeName, status: s.status, scheme: s.scheme })), warnings };
  const status = warnings.length ? "completed_with_warnings" : "completed";
  const { data: upload, error: insertError } = await db.from("user_cas_uploads").insert({
    user_id: user.id, document_sha256: digest, provider: pdf.provider, statement_date: parsed.statementDate, processing_status: status, completed_at: new Date().toISOString(), reconciliation_status: "unavailable", report,
  }).select("id,created_at,provider,statement_date,processing_status,reconciliation_status,report").single();
  if (insertError) return NextResponse.json({ error: "Could not save the private processing report. The PDF itself was discarded." }, { status: 500 });
  const identities = identity.schemes.flatMap(s => {
    const base = {
      user_id: user.id, cas_upload_id: upload.id, extracted_scheme_name: s.originalSchemeName,
      scheme_id: s.scheme?.id ?? null, scheme_code: s.scheme?.code && /^\d+$/.test(s.scheme.code) ? Number(s.scheme.code) : null,
      match_status: s.status, match_candidates: s.scheme ? [s.scheme] : [], metadata: { source: "cas_parser", isin: s.isin },
    };
    const mine = holdings.filter(h => h.isin === s.isin);
    if (!mine.length) return [{ ...base, folio_masked: null as string | null, units: null as number | null, nav: null as number | null, nav_date: null as string | null, market_value: null as number | null, cost_value: null as number | null }];
    return mine.map((h, i) => ({ ...base, folio_masked: mine.findIndex(x => x.folio === h.folio) === i ? h.folio : `${h.folio ?? ""} (${i + 1})`, units: h.units, nav: h.nav, nav_date: h.navDate, market_value: h.value, cost_value: h.cost }));
  });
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
