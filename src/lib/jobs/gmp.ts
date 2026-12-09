/** Optional adapter for a licensed GMP provider. Grey market data is unofficial. */
export type GmpValue={name:string;symbol?:string|null;isin?:string|null;amount:number|null;percentage:number|null;updatedAt:string|null;source:string;ipoData:Record<string,unknown>};
const normalized=(value:string)=>value.normalize("NFKD").toLowerCase().replace(/\b(limited|ltd|ipo|the)\b/g," ").replace(/[^a-z0-9]+/g," ").trim().replace(/\s+/g," ");
const number=(value:unknown)=>{if(value==null||value==="")return null;const parsed=Number(String(value).replace(/[^\d.-]/g,""));return Number.isFinite(parsed)?parsed:null;};
function rows(payload:unknown):Record<string,unknown>[] {
  if(Array.isArray(payload))return payload.filter(x=>x&&typeof x==="object") as Record<string,unknown>[];
  if(!payload||typeof payload!=="object")return [];
  const root=payload as Record<string,unknown>;
  for(const key of ["data","ipos","results","items"])if(Array.isArray(root[key]))return rows(root[key]);
  return [root];
}
const get=(row:Record<string,unknown>,...keys:string[])=>{for(const key of keys){const actual=Object.keys(row).find(k=>k.toLowerCase()===key.toLowerCase());if(actual&&row[actual]!=null&&row[actual]!=="")return row[actual];}return null;};
export function parseGmpPayload(payload:unknown,source:string,now=new Date().toISOString()):GmpValue[]{
  return rows(payload).flatMap(row=>{const name=get(row,"name","company","companyName","issuer");const nested=get(row,"gmp");const gmp=nested&&typeof nested==="object"?nested as Record<string,unknown>:{};const amount=number(get(gmp,"price","price_value")??get(row,"gmp_amount","gmpAmount","gmp","premium","amount"));if(typeof name!=="string")return[];return [{name,symbol:typeof get(row,"symbol","nseSymbol")==="string"?String(get(row,"symbol","nseSymbol")).toUpperCase():null,isin:typeof get(row,"isin")==="string"?String(get(row,"isin")).toUpperCase():null,amount,percentage:number(get(gmp,"percentage")??get(row,"gmp_percentage","gmpPercentage","percentage","gmpPercent")),updatedAt:typeof (get(gmp,"updated_at")??get(row,"updated_at","updatedAt","timestamp"))==="string"?String(get(gmp,"updated_at")??get(row,"updated_at","updatedAt","timestamp")):now,source,ipoData:row}];});
}
export function matchGmp(ipo:{name:string;symbol?:string|null;isin?:string|null},values:GmpValue[]):GmpValue|null {
  const matches=values.filter(value=>{
    if(ipo.isin&&value.isin)return ipo.isin.toUpperCase()===value.isin;
    if(ipo.symbol&&value.symbol)return ipo.symbol.toUpperCase()===value.symbol;
    return normalized(ipo.name)===normalized(value.name)&&(!ipo.symbol||!value.symbol);
  });
  return matches.length===1?matches[0]!:null;
}
export async function fetchGmpValues():Promise<{configured:boolean;values:GmpValue[];error?:string}> {
  const endpoint=process.env.IPO_GMP_API_URL||(process.env.IPO_GMP_API_KEY?"https://www.ipoguru.in/api/v2/ipos?months=0":undefined);
  if(!endpoint)return {configured:false,values:[]};
  try{new URL(endpoint);}catch{return {configured:true,values:[],error:"IPO_GMP_API_URL must be a valid URL"};}
  let last="provider request failed";
  try{
    const response=await fetch(endpoint,{cache:"no-store",headers:{accept:"application/json",...(process.env.IPO_GMP_API_KEY?{"X-API-KEY":process.env.IPO_GMP_API_KEY}:{})},signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw new Error(`provider answered ${response.status}`);
    const values=parseGmpPayload(await response.json(),"IPO Guru");
    return {configured:true,values};
  }catch(error){last=error instanceof Error?error.message:"provider request failed";}
  return {configured:true,values:[],error:last};
}
