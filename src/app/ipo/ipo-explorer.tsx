"use client";
import { useMemo, useState } from "react";
import { IpoCard } from "@/components/ipo-card";
import { stage, type IpoStage } from "@/lib/core/ipo";
import type { Ipo } from "@/lib/market";

const GROUPS:[IpoStage,string,string][]=[
  ["upcoming","Upcoming","No announced issues are in the saved data."],["open","Open now","No IPOs are currently accepting applications."],
  ["closed","Closed","No recently closed issues are in the saved data."],["awaiting_listing","Awaiting listing","No closed issues are awaiting confirmed listing in the saved data."],
  ["recently_listed","Recently listed","No exchange-confirmed listings from the last 30 days."],["historical","Historical","No exchange-confirmed historical listings are in the saved data."],
  ["cancelled","Cancelled","No cancelled issues in the saved data."],["withdrawn","Withdrawn","No withdrawn issues in the saved data."],
];
type View="lifecycle"|"calendar";
export function IpoExplorer({ipos}:{ipos:Ipo[]}){
  const [query,setQuery]=useState(""),[board,setBoard]=useState("all"),[view,setView]=useState<View>("lifecycle");
  const filtered=useMemo(()=>ipos.filter(i=>(board==="all"||i.kind===board)&&i.name.toLowerCase().includes(query.trim().toLowerCase())),[ipos,board,query]);
  const events=useMemo(()=>filtered.flatMap(ipo=>[
    {date:ipo.open_date,event:"Opens",ipo},{date:ipo.close_date,event:"Closes",ipo},{date:ipo.allotment_date,event:"Allotment",ipo},{date:ipo.listing_date,event:"Expected listing",ipo},
  ]).filter((x):x is {date:string;event:string;ipo:Ipo}=>Boolean(x.date)).sort((a,b)=>a.date.localeCompare(b.date)),[filtered]);
  if(!ipos.length)return <section className="panel p-6"><h2 className="text-2xl font-bold">No IPO data has been loaded</h2><p className="mt-2 max-w-3xl text-sm text-muted">This page displays issues saved in Supabase; opening the page does not fetch exchange data. Run the IPO ingestion job and check its result before refreshing this page.</p><ol className="mt-4 list-decimal space-y-2 pl-5 text-sm"><li>Apply the database migration with <code>supabase db push</code>.</li><li>For local development, set <code>LOCAL_SCHEDULER=on</code>, restart the app, or run <code>npm run job -- ipo</code> while the app is running and <code>CRON_SECRET</code> is configured.</li><li>For deployment, configure the IPO jobs in <code>supabase/schedule.sql</code> with your app URL and cron secret.</li></ol><p className="mt-4 text-xs text-muted">If the job reports an NSE or BSE source error, ingestion could not retrieve usable exchange records; the tracker intentionally does not show fabricated sample issues.</p></section>;
  return <>
    <div className="panel mb-7 grid gap-3 p-4 md:grid-cols-[1fr_auto_auto] md:items-end">
      <label className="text-xs font-semibold text-muted">Search company<input className="field mt-1" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Company name"/></label>
      <label className="text-xs font-semibold text-muted">Issue board<select className="field mt-1" value={board} onChange={e=>setBoard(e.target.value)}><option value="all">Mainboard + SME</option><option value="Mainboard">Mainboard</option><option value="SME">SME</option></select></label>
      <div className="flex gap-2"><button className={`btn ${view==="lifecycle"?"bg-brand text-white":"border border-line"}`} onClick={()=>setView("lifecycle")}>Lifecycle</button><button className={`btn ${view==="calendar"?"bg-brand text-white":"border border-line"}`} onClick={()=>setView("calendar")}>Calendar</button></div>
    </div>
    {view==="calendar"?<section className="panel p-5"><h2 className="text-2xl font-bold">IPO event calendar</h2><p className="mt-1 text-sm text-muted">Dates are tentative unless confirmed by an exchange source.</p>{events.length?<div className="mt-4 divide-y divide-line">{events.map((event,i)=><article key={`${event.ipo.id}-${event.event}-${i}`} className="grid gap-1 py-3 sm:grid-cols-[9rem_10rem_1fr_auto] sm:items-center"><time className="font-semibold tabular-nums">{new Date(`${event.date}T00:00:00+05:30`).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"})}</time><span className="text-sm text-muted">{event.event}</span><span className="font-semibold">{event.ipo.name}</span><span className="w-fit rounded-full bg-canvas px-2 py-1 text-xs">{event.ipo.kind} - {event.ipo.source_status??"unknown freshness"}</span></article>)}</div>:<p className="mt-4 text-sm text-muted">No dated IPO events match these filters.</p>}</section>:<div className="space-y-10">{GROUPS.map(([key,title,empty])=>{const rows=filtered.filter(i=>stage(i)===key).slice(0,key==="historical"?100:30);return <section id={`ipo-${key}`} key={key} className="scroll-mt-6"><h2 className="mb-4 text-3xl font-bold">{title}<span className="ml-2 align-middle font-sans text-sm font-medium text-muted">{rows.length}</span></h2>{rows.length?<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{rows.map(ipo=><IpoCard key={ipo.id} ipo={ipo}/>)}</div>:<p className="text-sm text-muted">{query||board!=="all"?"No matching issues.":empty}</p>}</section>})}</div>}
  </>;
}
