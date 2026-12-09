import { isGoldScheme, parseNavAll } from "@/lib/core/amfi";
import { DEFAULT_IMPORT_DUTY_PERCENT, goldPerGram } from "@/lib/core/gold";
import { canonicalIpoKey, fromApi, type IpoRow } from "@/lib/core/ipo";
import { adminClient } from "@/lib/supabase/admin";
import { runAlerts } from "./alerts";
import { emailReady, sendAlertEmail } from "./email";
import { AMFI_URL, enrichNseIpos, fetchBseIpos, fetchGoldSpot, fetchHistory, fetchIpoPage, fetchNavFile, fetchNseIpos } from "./sources";
import { fetchGmpValues, matchGmp } from "./gmp";

type Report = Record<string, unknown> & { seen: number; written: number };

/** Daily prices for every fund, then fund alerts. */
async function nav(dry: boolean): Promise<Report> {
  const rows = parseNavAll(await fetchNavFile());
  // A short or broken file must not overwrite good data.
  if (rows.length < 5000) throw new Error(`AMFI file had only ${rows.length} prices, so nothing was saved`);
  const newest = rows.reduce((max, r) => (r.nav_date > max ? r.nav_date : max), "");
  const info = { newest, goldFunds: rows.filter((r) => isGoldScheme(r.scheme_name)).length, fundHouses: new Set(rows.map((r) => r.amc_name)).size };
  if (dry) return { seen: rows.length, written: 0, ...info };

  const db = adminClient();
  let written = 0, history = 0;
  for (let i = 0; i < rows.length; i += 4000) {
    const { data, error } = await db.rpc("apply_nav_rows", { p_rows: rows.slice(i, i + 4000) });
    if (error) throw error;
    written += data.schemes;
    history += data.history;
  }
  return { seen: rows.length, written, history, ...info, alerts: await runAlerts(db, "fund") };
}

/** One gold reading, then gold alerts. */
async function gold(dry: boolean): Promise<Report> {
  const { spot, updatedAt } = await fetchGoldSpot();
  const duty = Number(process.env.GOLD_IMPORT_DUTY_PERCENT || DEFAULT_IMPORT_DUTY_PERCENT);
  const prices = goldPerGram(spot, duty);
  const reading = { source_updated_at: updatedAt, spot_inr_per_ounce: spot, duty_percent: duty, ...prices };
  if (dry) return { seen: 1, written: 0, ...reading };

  const db = adminClient();
  const { error } = await db.from("gold_rates").upsert(reading, { onConflict: "source_updated_at" });
  if (error) throw error;
  return { seen: 1, written: 1, ...prices, alerts: await runAlerts(db, "gold") };
}

/** Official exchange feeds are primary. If one exchange is unavailable, rows
 * from the other are ingested and marked partial; no saved rows are deleted. */
async function ipo(dry: boolean): Promise<Report> {
  const [nseResult,bseResult]=await Promise.allSettled([fetchNseIpos(),fetchBseIpos()]);
  const problems:string[]=[];
  const nse=nseResult.status==="fulfilled"?nseResult.value:(problems.push(`NSE: ${nseResult.reason instanceof Error?nseResult.reason.message:"failed"}`),[]);
  const bse=bseResult.status==="fulfilled"?bseResult.value:(problems.push(`BSE: ${bseResult.reason instanceof Error?bseResult.reason.message:"failed"}`),[]);
  const feeds=nse.length+bse.length;
  if(!feeds)throw new Error(problems.join("; ")||"Both official IPO sources returned no records");
  const detailResult=nse.length?await enrichNseIpos(nse):{items:[],attempted:0,successful:0,failed:[] as string[]};
  const sourceItems=[...detailResult.items,...bse];
  const records=sourceItems.flatMap((item)=>{const row=fromApi(item);return row?[{row,item}]:[];});
  const found=records.map(({row})=>row);
  if(!found.length)throw new Error("Official exchange feeds returned records that could not be validated");
  const sourceCounts:Record<string,number>={};
  for(const {row,item} of records){const source=item.sourceUrl??row.source;sourceCounts[source]=(sourceCounts[source]??0)+1;}
  const populated={subscription:found.filter(x=>x.sub_qib!=null||x.sub_nii!=null||x.sub_retail!=null).length,lotSize:found.filter(x=>x.lot_size!=null).length,allotmentDate:found.filter(x=>x.allotment_date!=null).length,listingDate:found.filter(x=>x.listing_date!=null).length};
  problems.push(...detailResult.failed.map(x=>`NSE detail ${x}`));
  if (!dry) {
    const db = adminClient();
    let written=0;
    for(const {row,item} of records) {
      const key=row.canonical_key??canonicalIpoKey({name:row.name,open_date:row.open_date});
      let query=db.from("ipos").select("*");
      if(key)query=query.eq("canonical_key",key);else query=query.eq("external_id",row.external_id);
      const {data:old,error:lookupError}=await query.maybeSingle();
      if(lookupError)throw lookupError;
      const now=new Date().toISOString();
      // Sparse/changed exchange responses cannot clear previously validated data.
      const merged:Record<string,unknown>={...row,external_id:old?.external_id??row.external_id,canonical_key:key??old?.canonical_key,updated_at:now,latest_source_at:now,source_status:problems.length?"partial":"fresh"};
      if(old)for(const field of ["symbol","isin","nse_symbol","bse_scrip_code","open_date","close_date","allotment_date","listing_date","price_min","price_max","lot_size","min_amount","issue_size","info_url","face_value","registrar_name","registrar_url","listing_price","listing_open","listing_high","listing_low","listing_close","latest_market_price","listing_confirmed_at"])if(merged[field]==null)merged[field]=old[field];
      for(const field of ["sub_total","sub_qib","sub_nii","sub_retail","rumoured_premium","rumoured_updated_at","gmp_amount","gmp_percentage","gmp_updated_at","gmp_source"])if(merged[field]===undefined)delete merged[field];
      const saved=old?await db.from("ipos").update(merged).eq("id",old.id):await db.from("ipos").insert(merged);
      const { error } = saved;
      if (error) throw error;
      written++;
      const {data:ipo}=await db.from("ipos").select("id").eq("external_id",old?.external_id??row.external_id).maybeSingle();
      if(!ipo)continue;
      const exchange=row.source==="NSE"?"NSE":"BSE";
      const sourceUrl=item.sourceUrl??(exchange==="NSE"?"https://www.nseindia.com/market-data/all-upcoming-issues-ipo":"https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx?id=1&Type=p");
      const {error:exchangeError}=await db.from("ipo_exchange_records").upsert({ipo_id:ipo.id,exchange,exchange_issue_id:item.id??row.external_id,symbol:row.symbol,scrip_code:row.bse_scrip_code,isin:row.isin,source_url:sourceUrl,last_seen_at:now,source_payload:item.sourcePayload??{}},{onConflict:"exchange,exchange_issue_id"});
      if(exchangeError)throw exchangeError;
      for(const category of item.subscriptionCategories??[]){
        const observedAt=now;
        const {error:historyError}=await db.from("ipo_subscription_history").upsert({ipo_id:ipo.id,exchange,category:category.category,bid_quantity:category.bidQuantity??null,offered_quantity:category.offeredQuantity??null,subscription_multiple:category.multiple??null,application_count:category.applications??null,observed_at:observedAt,source_url:sourceUrl,source_payload:item.sourcePayload??{}},{onConflict:"ipo_id,exchange,category,observed_at"});
        if(historyError)throw historyError;
      }
    }
    return {seen:found.length,written,problems,exchanges:{NSE:nse.length,BSE:bse.length},details:{attempted:detailResult.attempted,succeeded:detailResult.successful,failed:detailResult.failed.length,...populated},sourceCounts};
  }
  const gmpConfigured=Boolean(process.env.IPO_GMP_API_URL||process.env.IPO_GMP_API_KEY);
  return { seen: found.length, written: 0, problems,exchanges:{NSE:nse.length,BSE:bse.length},details:{attempted:detailResult.attempted,succeeded:detailResult.successful,failed:detailResult.failed.length,...populated},sourceCounts };
}

/** One IPO Guru request refreshes the current open/upcoming GMP list. */
async function ipo_gmp(dry:boolean):Promise<Report>{
  if(!process.env.IPO_GMP_API_KEY&&!process.env.IPO_GMP_API_URL)return {seen:0,written:0,configured:false};
  if(dry)return {seen:0,written:0,configured:true,dry:true,requestsUsed:0};
  const db=adminClient();
  const indiaNow=new Date(Date.now()+330*60_000).toISOString();
  const indiaDate=indiaNow.slice(0,10);
  const cutoff=new Date(`${indiaDate}T00:00:00+05:30`).toISOString();
  const {count,error:countError}=await db.from("data_ingestion_logs").select("id",{count:"exact",head:true}).eq("job_name","ipo_gmp").gte("started_at",cutoff);
  if(countError)throw countError;
  const requestsUsed=count??0;
  if(requestsUsed>9)return {seen:0,written:0,configured:true,skipped:"daily_limit",requestsUsed};
  const result=await fetchGmpValues();
  if(result.error)throw new Error(`IPO Guru GMP request failed: ${result.error}`);
  const {data:ipos,error:ipoError}=await db.from("ipos").select("id,name,symbol,nse_symbol,isin,open_date,close_date,allotment_date,listing_date,price_min,price_max,lot_size,min_amount,issue_size,info_url,sub_total,listing_price,latest_market_price");
  if(ipoError)throw ipoError;
  let written=0,matched=0;
  for(const ipo of ipos??[]){
    const value=matchGmp({name:ipo.name,symbol:ipo.nse_symbol??ipo.symbol,isin:ipo.isin},result.values);
    if(!value)continue;
    matched++;
    const raw=value.ipoData;
    const update:Record<string,unknown>={ipoguru_data:raw};
    if(typeof raw.slug==="string")update.ipoguru_slug=raw.slug;
    if(typeof raw.sector==="string")update.ipoguru_sector=raw.sector;
    if(typeof raw.industry==="string")update.ipoguru_industry=raw.industry;
    const copyIfMissing=(dbField:string,apiField:string)=>{const value=raw[apiField];if(ipo[dbField as keyof typeof ipo]==null&&value!=null&&value!=="")update[dbField]=value;};
    for(const [dbField,apiField] of [["open_date","open_date"],["close_date","close_date"],["allotment_date","allotment_date"],["listing_date","listing_date"],["price_min","price_min"],["price_max","price_max"],["lot_size","lot_size"],["min_amount","min_investment"],["issue_size","issue_size"],["sub_total","subscription_total"],["listing_price","listing_price"],["latest_market_price","cmp"]])copyIfMissing(dbField,apiField);
    if(!ipo.info_url&&typeof raw.web_url==="string")update.info_url=raw.web_url;
    if(value.amount!=null){update.gmp_amount=value.amount;update.gmp_percentage=value.percentage;update.gmp_updated_at=value.updatedAt;update.gmp_source="IPO Guru";}
    if(!Object.keys(update).length)continue;
    const {error}=await db.from("ipos").update(update).eq("id",ipo.id);
    if(error)throw error;
    written++;
  }
  return {seen:result.values.length,written,matched,configured:true,requestsUsed:requestsUsed+1,provider:"IPO Guru",dataTypes:["IPO dates","price band","lot size","issue size","minimum investment","total subscription when provided","listing data when provided","current GMP"]};
}

/** Loads past prices for funds that have just started being tracked. */
async function backfill(dry: boolean): Promise<Report> {
  const db = adminClient();
  const { data: waiting, error } = await db.from("mutual_fund_schemes").select("id,scheme_code")
    .eq("track_history", true).is("history_filled_at", null).order("scheme_code").limit(8);
  if (error) throw error;
  let written = 0;
  const problems: string[] = [];
  for (const scheme of dry ? [] : waiting) {
    try {
      const points = await fetchHistory(Number(scheme.scheme_code));
      for (let i = 0; i < points.length; i += 1000) {
        const batch = points.slice(i, i + 1000).map((p) => ({ scheme_id: scheme.id, nav_date: p.date, nav: p.nav, source_url: "https://api.mfapi.in" }));
        // Prices already saved from AMFI win over the copy from mfapi.in.
        const saved = await db.from("scheme_nav_history").upsert(batch, { onConflict: "scheme_id,nav_date", ignoreDuplicates: true });
        if (saved.error) throw saved.error;
        written += batch.length;
      }
      await db.from("mutual_fund_schemes").update({ history_filled_at: new Date().toISOString() }).eq("id", scheme.id);
      await new Promise((done) => setTimeout(done, 500));
    } catch (problem) {
      problems.push(`${scheme.scheme_code}: ${problem instanceof Error ? problem.message : "failed"}`);
    }
  }
  return { seen: waiting.length, written, problems };
}

/** Sends one test message to your own address, to check the email settings. */
async function email(dry: boolean): Promise<Report> {
  if (!emailReady()) throw new Error("Email is not set up: add SMTP_USER and SMTP_PASSWORD to .env, then restart the app");
  if (dry) return { seen: 0, written: 0, ready: true };
  await sendAlertEmail(process.env.SMTP_USER!, ["Test message: your Fundscope email alerts are working"]);
  return { seen: 1, written: 1, sentTo: process.env.SMTP_USER };
}

export const JOBS = { nav, gold, ipo, ipo_gmp, backfill, email } as const;
export type JobName = keyof typeof JOBS;

/** Runs a job and records the result. A dry run only reads from the source and saves nothing. */
export async function runJob(name: JobName, dry: boolean): Promise<Report> {
  if (dry) return JOBS[name](true);
  const db = adminClient();
  const source = { nav: AMFI_URL, gold: "gold-api.com", ipo: "NSE/BSE official public issue feeds", ipo_gmp:"IPO Guru", backfill: "mfapi.in", email: "smtp" }[name];
  const log = await db.from("data_ingestion_logs").insert({ source, job_name: name, status: "running" }).select("id").single();
  const finish = (fields: object) => log.data && db.from("data_ingestion_logs").update({ ...fields, completed_at: new Date().toISOString() }).eq("id", log.data.id);
  try {
    const report = await JOBS[name](false);
    await finish({ status: "succeeded", records_seen: report.seen, records_written: report.written });
    return report;
  } catch (error) {
    const message = error instanceof Error ? error.message : (error as { message?: string })?.message ?? "Job failed";
    await finish({ status: "failed", error_message: message.slice(0, 500) });
    throw new Error(message);
  }
}
