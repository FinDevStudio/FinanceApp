/** Every outside data source is called from here, so one can be swapped without touching the rest. */
import { get as httpsGet } from "node:https";
export const AMFI_URL = "https://portal.amfiindia.com/spages/NAVAll.txt";
const AGENT = { "user-agent": "Fundscope/1.0" };

async function get(url: string, init: RequestInit & { next?: { revalidate: number } } = {}, timeout = 60_000) {
  const response = await fetch(url, { ...init, headers: { ...AGENT, ...init.headers }, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return response;
}

/** AMFI: the official price of every fund, in one file. */
export const fetchNavFile = async () => (await get(AMFI_URL, { cache: "no-store" })).text();

/** gold-api.com: international spot price. Its terms allow commercial use. */
export async function fetchGoldSpot(revalidate?: number) {
  const body = await (await get("https://api.gold-api.com/price/XAU/INR", revalidate ? { next: { revalidate } } : { cache: "no-store" })).json();
  if (body.currency !== "INR" || typeof body.price !== "number" || !body.updatedAt) throw new Error("gold-api.com sent an unexpected reply");
  return { spot: body.price as number, updatedAt: body.updatedAt as string };
}

/**
 * fawazahmed0/exchange-api (CC0, free for any use): the international gold price on a past day, in rupees per ounce.
 * Returns null for the few days it does not have.
 */
export async function fetchGoldSpotOn(date: string) {
  for (const url of [`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/xau.min.json`, `https://${date}.currency-api.pages.dev/v1/currencies/xau.min.json`]) {
    try {
      const body = await (await get(url, { cache: "no-store" })).json();
      if (body.date === date && typeof body.xau?.inr === "number") return body.xau.inr as number;
    } catch { /* Try the mirror. */ }
  }
  return null;
}

/** GDELT often takes ten seconds just to connect, longer than fetch() waits, so this uses its own timeout. */
function slowGet(url: URL, timeout: number) {
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    const request = httpsGet(url, { headers: AGENT, signal: AbortSignal.timeout(timeout) }, (response) => {
      let text = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { text += chunk; });
      response.on("end", () => resolve({ status: response.statusCode ?? 0, text }));
      response.on("error", reject);
    });
    request.on("error", reject);
  });
}

/**
 * GDELT: headlines from news sites worldwide. Free for commercial use with credit.
 * It allows one request every five seconds, so wait and try again when it says so.
 */
export async function fetchGdelt(region: "india" | "world", attempts = 3) {
  const url = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
  const query = region === "india"
    ? '(sensex OR nifty OR "stock market" OR "mutual fund" OR IPO OR rupee OR "gold price") sourcecountry:IN sourcelang:english'
    : '("stock market" OR "wall street" OR "federal reserve" OR "oil prices" OR "global markets" OR "central bank") -sourcecountry:IN sourcelang:english';
  for (const [key, value] of Object.entries({ query, mode: "ArtList", format: "json", maxrecords: "60", sort: "DateDesc", timespan: "2d" })) url.searchParams.set(key, value);
  let problem = "GDELT did not answer";
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt) await new Promise((done) => setTimeout(done, 10_000));
    try {
      const { status, text } = await slowGet(url, 30_000);
      if (status === 200 && text.startsWith("{")) return JSON.parse(text) as unknown;
      problem = status === 429 ? "GDELT is rate limiting requests" : `GDELT answered ${status}`;
    } catch (error) {
      problem = error instanceof Error ? error.message : problem;
    }
  }
  throw new Error(problem);
}

/** mfapi.in: a fund's full price history. `revalidate` lets pages reuse a recent copy. */
export async function fetchHistory(schemeCode: number, revalidate?: number) {
  // A page (it passes `revalidate`) must not keep a reader waiting; a background job can.
  const response = await get(`https://api.mfapi.in/mf/${schemeCode}`, revalidate ? { next: { revalidate } } : { cache: "no-store" }, revalidate ? 8_000 : 60_000);
  const body = (await response.json()) as { data?: { date: string; nav: string }[] };
  const points: { date: string; nav: number }[] = [];
  for (const row of body.data ?? []) {
    const [d, m, y] = row.date.split("-");
    const nav = Number(row.nav);
    if (y && Number.isFinite(nav) && nav > 0) points.push({ date: `${y}-${m}-${d}`, nav });
  }
  return points.sort((a, b) => a.date.localeCompare(b.date));
}

/** ipoalerts.in: one page of IPOs. The free plan returns one IPO per request. */
export async function fetchIpoPage(status: "open" | "upcoming", page: number, key: string) {
  const response = await get(`https://api.ipoalerts.in/ipos?status=${status}&page=${page}&limit=1`, { cache: "no-store", headers: { "x-api-key": key } });
  return (await response.json()) as { meta?: { totalPages?: number }; ipos?: import("@/lib/core/ipo").IpoApiItem[] };
}

export type ExchangeIpo = import("@/lib/core/ipo").IpoApiItem;
const NSE_HOME = "https://www.nseindia.in";
const NSE_REFERER = `${NSE_HOME}/market-data/all-upcoming-issues-ipo`;
const nseSessionCookies = new WeakMap<ExchangeIpo[],string>();
const BSE_ISSUES = "https://www.bseindia.com/markets/PublicIssues/IPOIssues_new.aspx?id=1&Type=p";
const BSE_SME_ISSUES = "https://www.bsesme.com/PublicIssues/PublicIssues.aspx?id=2";

async function exchangeFetch(url: string, headers: Record<string,string>, retries = 2) {
  let last: unknown;
  for (let attempt=0; attempt<=retries; attempt++) {
    try {
      const response = await fetch(url, { cache:"no-store", redirect:"follow", headers, signal: AbortSignal.timeout(20_000) });
      if (response.status === 429 || response.status >= 500) throw new Error(`${new URL(url).host} answered ${response.status}`);
      if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
      return response;
    } catch (error) {
      const cause = error && typeof error === "object" && "cause" in error ? (error as {cause?:{code?:string}}).cause : undefined;
      const detail = cause?.code ? `${cause.code}: ${error instanceof Error ? error.message : "request failed"}` : error instanceof Error ? error.message : "request failed";
      last = new Error(`${new URL(url).host}: ${detail}`);
      if (attempt < retries) await new Promise(resolve => setTimeout(resolve, 300 * 2 ** attempt));
    }
  }
  throw last instanceof Error ? last : new Error("Exchange request failed");
}

function recordArray(payload: unknown): Record<string,unknown>[] {
  if (Array.isArray(payload)) return payload.filter(x=>x && typeof x === "object") as Record<string,unknown>[];
  if (!payload || typeof payload !== "object") return [];
  const obj=payload as Record<string,unknown>;
  for (const key of ["data","ipoList","issues","records","result","ipoData"]) if (Array.isArray(obj[key])) return (obj[key] as unknown[]).filter(x=>x && typeof x === "object") as Record<string,unknown>[];
  for (const key of ["data","result","response"]) if (obj[key] && typeof obj[key] === "object") {
    const nested = recordArray(obj[key]);
    if (nested.length) return nested;
  }
  return [];
}
const val=(o:Record<string,unknown>,...keys:string[])=>{for(const k of keys){const found=Object.keys(o).find(x=>x.toLowerCase()===k.toLowerCase());const v=found?o[found]:undefined;if(v!==null&&v!==undefined&&v!=="")return v;}return null;};
const text=(v:unknown)=>typeof v==="string"||typeof v==="number"?String(v).trim():null;
const exchangeDate=(v:unknown)=>{
  const s=text(v); if(!s)return null;
  if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(0,10);
  const dmy=s.match(/^(\d{1,2})[-/ ]([A-Za-z]{3,}|\d{1,2})[-/ ](\d{4})/);
  if(dmy){const month=Number.isNaN(Number(dmy[2]))?new Date(`${dmy[2]} 1 2000`).getMonth()+1:Number(dmy[2]);if(month>=1&&month<=12)return `${dmy[3]}-${String(month).padStart(2,"0")}-${dmy[1].padStart(2,"0")}`;}
  return null;
};
const num=(v:unknown)=>{if(v===null||v===undefined||v==="")return null;const n=Number(String(v).replace(/[^\d.-]/g,""));return Number.isFinite(n)?n:null;};

const keyNorm=(value:string)=>value.toLowerCase().replace(/[^a-z0-9]/g,"");
function walkRecords(value:unknown,out:Record<string,unknown>[]=[]):Record<string,unknown>[] {
  if(Array.isArray(value)){for(const item of value)walkRecords(item,out);return out;}
  if(value&&typeof value==="object") {const record=value as Record<string,unknown>;out.push(record);for(const item of Object.values(record))if(item&&typeof item==="object")walkRecords(item,out);}
  return out;
}
function nestedValue(payload:unknown, aliases:string[]) {
  const wanted=new Set(aliases.map(keyNorm));
  for(const record of walkRecords(payload)) for(const [key,value] of Object.entries(record)) if(wanted.has(keyNorm(key))&&value!=null&&value!=="") return value;
  return null;
}
function titledValue(payload:unknown, terms:RegExp):unknown {for(const record of walkRecords(payload)){const title=val(record,"title","label","name","event","eventName");if(typeof title==="string"&&terms.test(title)){const value=val(record,"value","date","eventDate","quantity");if(value!=null)return value;}}return null;}
function categoryLabel(record:Record<string,unknown>) { return text(val(record,"category","categoryName","investorCategory","label","name","investorType","bidCategory")); }
export function parseNseCategories(payload:unknown):NonNullable<ExchangeIpo["subscriptionCategories"]> {
  const root=payload&&typeof payload==="object"?payload as Record<string,unknown>:{};
  const active=root.activeCat&&typeof root.activeCat==="object"?root.activeCat as Record<string,unknown>:null;
  const selected=active&&Array.isArray(active.dataList)?active.dataList:root.bidDetails;
  const categoryRows=Array.isArray(selected)?(selected as Record<string,unknown>[]).filter(r=>categoryLabel(r)):walkRecords(payload).filter(r=>categoryLabel(r));
  const result:NonNullable<ExchangeIpo["subscriptionCategories"]>=[];
  for(const row of categoryRows){
    const category=categoryLabel(row)!;
    const offered=num(val(row,"offeredQuantity","sharesOffered","issueSize","offered","totalIssueSize","noOfShareOffered","noOfSharesOffered"));
    const bid=num(val(row,"bidQuantity","sharesBid","totalBids","demandQuantity","noOfSharesBid","noOfsharesBid"));
    let multiple=num(val(row,"subscriptionMultiple","timesSubscribed","subscription","multiple","noOfTime","noOfTimecons","noOfTotalMeant"));
    if(multiple==null&&bid!=null&&offered!=null&&offered>0) multiple=bid/offered;
    if(multiple!=null&&/qib|qualified institutional|nii|nib|non institutional|hni|retail|rii|individual|overall|total/i.test(category)) result.push({category,bidQuantity:bid,offeredQuantity:offered,multiple});
  }
  // Some NSE versions expose summary numbers as top-level fields.
  const direct=[
    ["QIB",["qibSubscription","qibSubscribed","qualifiedInstitutionalInvestorSubscription"]],
    ["NII",["niiSubscription","nibSubscription","niiSubscribed","nonInstitutionalSubscription"]],
    ["Retail",["retailSubscription","riiSubscription","retailSubscribed"]],
    ["Overall",["noOfTotalMeantcons","noOfTimecons","noOfTime","subscriptionMultiple"]],
  ] as const;
  const rootRecord=payload&&typeof payload==="object"&&!Array.isArray(payload)?payload as Record<string,unknown>:{};
  for(const [category,aliases] of direct){const multiple=num(val(rootRecord,...aliases));if(multiple!=null&&!result.some(r=>keyNorm(r.category)===keyNorm(category)))result.push({category,multiple});}
  // NII is calculated only from underlying demand/offer quantities, never by adding multiples.
  if(!result.some(r=>/^(nii|nib)$/i.test(r.category))){const small=result.find(r=>/snii|smallnii/i.test(r.category)),big=result.find(r=>/bnii|bignii/i.test(r.category));if(small&&big){const bid=(small.bidQuantity??0)+(big.bidQuantity??0),offered=(small.offeredQuantity??0)+(big.offeredQuantity??0);if(bid>0&&offered>0)result.push({category:"NII",bidQuantity:bid,offeredQuantity:offered,multiple:bid/offered});}}
  return result;
}

/** Enrich public NSE listing rows through its issue detail endpoint. Failures
 * are isolated per symbol and sparse details never replace listing data. */
export async function enrichNseIpos(items:ExchangeIpo[], options:{delayMs?:number; request?:(url:string,headers:Record<string,string>)=>Promise<unknown>; sessionCookies?:string}={}):Promise<{items:ExchangeIpo[];attempted:number;successful:number;failed:string[]}> {
  const liveFrom=new Date(Date.now()-3*86_400_000).toISOString().slice(0,10);
  const symbols=[...new Set(items.filter(x=>x.exchange==="NSE"&&x.symbol&&(!(x.endDate??x.startDate)||(x.endDate??x.startDate)!>=liveFrom)).map(x=>x.symbol!))];
  const delay=Math.max(300,Math.min(500,options.delayMs??Number(process.env.NSE_IPO_DETAIL_DELAY_MS||350)));
  const headers:Record<string,string>={"user-agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36","accept":"application/json, text/plain, */*","accept-language":"en-US,en;q=0.9","referer":NSE_REFERER,"origin":NSE_HOME};
  let home:Response|null=null;
  if(!options.request&&!nseSessionCookies.has(items)){
    try{home=await exchangeFetch(NSE_REFERER,{...headers,accept:"text/html,application/xhtml+xml"});}
    catch(error){const reason=error instanceof Error?error.message:"NSE session request failed";return {items,attempted:symbols.length,successful:0,failed:symbols.map(symbol=>`${symbol}: ${reason}`)};}
  }
  const cookies=options.sessionCookies??nseSessionCookies.get(items)??home?.headers.getSetCookie?.().map(c=>c.split(";",1)[0]).join("; ")??"";
  if(cookies)headers.cookie=cookies;
  const failed:string[]=[];let successful=0;
  const details=new Map<string,unknown>();
  const one=async(symbol:string)=>{
    try {const url=`${NSE_HOME}/api/ipo-detail?symbol=${encodeURIComponent(symbol)}`;const payload=options.request?await options.request(url,headers):await (await exchangeFetch(url,headers)).json();if(!payload||typeof payload!=="object")throw new Error("unexpected detail response");details.set(symbol,payload);successful++;}
    catch(error){failed.push(`${symbol}: ${error instanceof Error?error.message:"request failed"}`);}
  };
  const lanes=options.request?1:3;
  let cursor=0;
  await Promise.all(Array.from({length:lanes},async()=>{while(cursor<symbols.length){const symbol=symbols[cursor++]!;await one(symbol);await new Promise(resolve=>setTimeout(resolve,delay));}}));
  const enriched=items.map(item=>{const payload=item.symbol?details.get(item.symbol):null;if(!payload)return item;
    const lot=num(nestedValue(payload,["lotSize","minimumBidQuantity","minBidQuantity","marketLot","bidLotSize","minimumLotSize"]))??num(titledValue(payload,/market\s*lot|bid\s*lot|lot\s*size|minimum\s*(?:bid\s*)?(?:order\s*)?quantity/i));
    const allotment=exchangeDate(nestedValue(payload,["allotmentDate","basisOfAllotmentDate","basisDate"]))??exchangeDate(titledValue(payload,/allotment|basis of allotment/i));
    const listing=exchangeDate(nestedValue(payload,["listingDate","expectedListingDate","proposedListingDate","tradingStartDate"]))??exchangeDate(titledValue(payload,/listing date|date of listing|listing of shares/i))??walkRecords(payload).map(r=>/listing/i.test(String(val(r,"event","eventName","description","activity")??""))?exchangeDate(val(r,"date","eventDate","scheduleDate")):null).find(Boolean)??null;
    const schedule=walkRecords(payload).filter(r=>exchangeDate(val(r,"date","eventDate","scheduleDate"))&&/allot/i.test(String(val(r,"event","eventName","description","activity")??""))).map(r=>({event:String(val(r,"event","eventName","description","activity")??"Allotment"),date:exchangeDate(val(r,"date","eventDate","scheduleDate"))!}));
    const directAllotment=allotment;
    if(directAllotment&&!schedule.some(s=>/allot/i.test(s.event)))schedule.push({event:"Allotment",date:directAllotment});
    const subscriptionCategories=parseNseCategories(payload);
    return {...item,minQty:lot??item.minQty,listingDate:listing??item.listingDate,schedule:schedule.length?schedule:item.schedule,subscriptionCategories:subscriptionCategories.length?subscriptionCategories:item.subscriptionCategories,sourcePayload:{...(item.sourcePayload??{}),detail:{lotSize:lot,allotmentDate:allotment,listingDate:listing,subscriptionCategories}}};
  });
  return {items:enriched,attempted:symbols.length,successful,failed};
}

export function normalizeExchangeRow(r:Record<string,unknown>, exchange:"NSE"|"BSE", index=0):ExchangeIpo|null {
  const name=text(val(r,"companyName","issuerName","name","company","securityName","issueName"));
  if(!name)return null;
  const start=exchangeDate(val(r,"issueStartDate","biddingStartDate","openDate","startDate","issueOpenDate","ipoStartDate"));
  const end=exchangeDate(val(r,"issueEndDate","biddingEndDate","closeDate","endDate","issueCloseDate","ipoEndDate"));
  const listing=exchangeDate(val(r,"listingDate","expectedListingDate","proposedListingDate"));
  const symbol=text(val(r,"symbol","nseSymbol","issueSymbol","tradingSymbol"));
  const isin=text(val(r,"isin","ISIN"));
  const band=text(val(r,"priceRange","priceBand","issuePrice","priceBandRange"));
  const bandNumbers=band?.replace(/,/g,"").match(/\d+(?:\.\d+)?/g)?.map(Number)??[];
  const low=num(val(r,"minPrice","priceMin","lowerPrice","floorPrice","priceBandFrom"))??(bandNumbers.length?Math.min(...bandNumbers):null);
  const high=num(val(r,"maxPrice","priceMax","upperPrice","capPrice","priceBandTo"))??(bandNumbers.length?Math.max(...bandNumbers):null);
  const issueType=text(val(r,"issueType","securityType","subType","issueCategory"));
  const segment=text(val(r,"segment","series","board","platform"));
  const id=text(val(r,"issueId","issueCode","id","scripCode","securityCode")) ?? `${exchange}:${symbol??name}:${start??index}`;
  const scheduleRaw=val(r,"allotmentDate","basisOfAllotmentDate");
  const issueSize=num(val(r,"issueSize","issueSizeAmount","issueSizeValue","totalIssueSize"));
  const lot=num(val(r,"lotSize","marketLot","minimumBidQuantity","minBidQuantity"));
  const registrar=text(val(r,"registrar","registrarName","registrarToIssue"));
  const infoUrl=text(val(r,"issueUrl","detailsUrl","url","documentUrl"));
  const categories=val(r,"categoryDetails","subscriptionCategories","subscription");
  const subscriptionCategories=Array.isArray(categories)?categories.map(c=>c&&typeof c==="object"?c as Record<string,unknown>:{}).map(c=>({category:text(val(c,"code","category","name"))??"Unknown",bidQuantity:num(val(c,"bidQuantity","bids","demandQuantity")),offeredQuantity:num(val(c,"offeredQuantity","issueSize","offered")),multiple:num(val(c,"subscription","timesSubscribed","multiple")),applications:num(val(c,"applicationCount","applications"))})):null;
  const status=String(val(r,"status","issueStatus")??"");
  const type=/debt|ncd/i.test(`${issueType??""} ${segment??""}`)?"DEBT":/sme|emerge/i.test(`${issueType??""} ${segment??""}`)?"SME":"MAINBOARD";
  const nseMultiple=num(val(r,"noOfTotalMeantcons","noOfTimecons","noOfTime","subscriptionMultiple"));
  const result:ExchangeIpo={id,name,symbol:symbol??undefined,type,startDate:start,endDate:end,listingDate:listing,priceRange:low!==null&&high!==null?`${low}-${high}`:null,minQty:lot,issueSize:issueSize!==null?String(issueSize):text(val(r,"issueSize")),infoUrl:infoUrl?.startsWith("https://")?infoUrl:(exchange==="NSE"?NSE_REFERER:BSE_ISSUES),isin,faceValue:num(val(r,"faceValue")),issueSizeValue:issueSize,registrar,issueStatus:/withdraw/i.test(status)?"withdrawn":/cancel/i.test(status)?"cancelled":"active",exchange,nseSymbol:exchange==="NSE"?symbol:null,bseScripCode:exchange==="BSE"?text(val(r,"scripCode","securityCode")):null,schedule:scheduleRaw&&exchangeDate(scheduleRaw)?[{event:"Allotment",date:exchangeDate(scheduleRaw)!}]:null,subscription:nseMultiple!==null?{timesSubscribed:nseMultiple}:null,sourceUrl:exchange==="NSE"?NSE_REFERER:BSE_ISSUES,sourcePayload:r,subscriptionCategories};
  return result;
}

/** Public NSE website JSON feeds. Prime a normal public session first and do
 * not attempt CAPTCHA/access-control workarounds. Empty or denied responses
 * are surfaced to the ingestion job so stored rows remain intact. */
export async function fetchNseIpos() {
  const headers={"user-agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36","accept":"application/json, text/plain, */*","accept-language":"en-US,en;q=0.9","referer":NSE_REFERER,"origin":NSE_HOME};
  const home=await exchangeFetch(NSE_REFERER,{...headers,accept:"text/html,application/xhtml+xml"});
  const cookies=home.headers.getSetCookie?.().map(c=>c.split(";",1)[0]).join("; ") ?? "";
  const apiHeaders={...headers,...(cookies?{cookie:cookies}:{})};
  const urls=[`${NSE_HOME}/api/all-upcoming-issues?category=ipo`,`${NSE_HOME}/api/ipo-current-issue`,`${NSE_HOME}/api/public-past-issues?index=equities`];
  const recentCutoff=new Date(Date.now()-120*86_400_000).toISOString().slice(0,10);
  const found:ExchangeIpo[]=[];
  const outcomes=await Promise.allSettled(urls.map(async(url)=>{const response=await exchangeFetch(url,apiHeaders);return recordArray(await response.json());}));
  for(const [n,outcome] of outcomes.entries()){if(outcome.status==="fulfilled"){const rows=outcome.value.map((r,i)=>normalizeExchangeRow(r,"NSE",i)).filter((x):x is ExchangeIpo=>!!x);found.push(...(n===2?rows.filter(x=>x.endDate&&x.endDate>=recentCutoff).map(x=>x.listingDate&&x.listingDate<=new Date(Date.now()+330*60_000).toISOString().slice(0,10)?{...x,listingConfirmedAt:`${x.listingDate}T10:00:00+05:30`}:x):rows));}}
  if(!found.length&&outcomes.every(x=>x.status==="rejected")){throw new Error(`NSE IPO feeds failed: ${outcomes.map(x=>x.status==="rejected"?String(x.reason):"").join("; ")}`);}
  if(!found.length)throw new Error("NSE IPO feeds returned no recognizable issue records");
  if(cookies)nseSessionCookies.set(found,cookies);
  return found;
}

/** Official BSE public issue tables. Parse only structured table rows and
 * preserve raw columns for diagnostics; if their markup changes, fail closed. */
export async function fetchBseIpos() {
  const urls=[BSE_ISSUES,BSE_SME_ISSUES];const found:ExchangeIpo[]=[];const failures:string[]=[];
  for(const url of urls){
    try {
    const response=await exchangeFetch(url,{"user-agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36","accept":"text/html,application/xhtml+xml","accept-language":"en-US,en;q=0.9"});
    const html=await response.text();
    const trRows=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m=>m[1]);
    const rows=trRows.map(row=>[...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c=>c[1].replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/\s+/g," ").trim()).filter(Boolean));
    for(let i=0;i<rows.length;i++){
      const cells=rows[i]; if(cells.length<3||/company|issue name/i.test(cells[0]))continue;
      const href=trRows[i]?.match(/<a\b[^>]+href=["']([^"']+)["']/i)?.[1];
      if(!exchangeDate(cells[1])||!exchangeDate(cells[2]))continue;
      const raw:Record<string,unknown>={companyName:cells[0],issueStartDate:cells[1],issueEndDate:cells[2],priceBand:cells[3]??null,faceValue:cells[4]??null,issueType:cells[5]??null,status:cells.join(" "),issueUrl:href?(href.startsWith("http")?href:new URL(href,url).href):null,board:url===BSE_SME_ISSUES?"SME":"Mainboard"};
      const normalized=normalizeExchangeRow(raw,"BSE",i);
      const recentCutoff=new Date(Date.now()-45*86_400_000).toISOString().slice(0,10);
      if(normalized&&normalized.endDate&&normalized.endDate>=recentCutoff)found.push({...normalized,sourceUrl:url});
    }
    } catch(error) { failures.push(error instanceof Error?error.message:"request failed"); }
  }
  if(!found.length)throw new Error(failures.length?`BSE issue pages failed: ${failures.join("; ")}`:"BSE public issue pages returned no recognizable issue records");
  return found;
}
