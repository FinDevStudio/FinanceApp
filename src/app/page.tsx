import Link from "next/link";
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, Bell, Calculator, ChevronDown, CircleHelp, FileText, LayoutDashboard, Search, Settings, ShieldCheck, SlidersHorizontal, Sparkles, WalletCards } from "lucide-react";
import { getFunds } from "@/lib/funds";
import { FundExplorer } from "./fund-explorer";

const nav = [
  { group: "WORKSPACE", items: [["Overview", LayoutDashboard, true], ["Fund Explorer", Search, false], ["Fund Comparison", BarChart3, false], ["Portfolio X-Ray", Sparkles, false]] },
  { group: "INTELLIGENCE", items: [["Stock Activity", Activity, false], ["Rolling Returns", ArrowUpRight, false], ["Direct vs Regular", Calculator, false], ["Watchlist", WalletCards, false]] },
  { group: "YOUR ACCOUNT", items: [["CAS Portfolio Audit", FileText, false], ["Settings", Settings, false]] },
] as const;
const fmt = (d: string | null) => d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "Not available";
const stats: { title: string; value: string; caption: string; Icon: typeof BarChart3 }[] = [
  { title: "Schemes tracked", value: "", caption: "AMFI-listed schemes", Icon: BarChart3 },
  { title: "AMCs tracked", value: "—", caption: "Populates after ingestion", Icon: WalletCards },
  { title: "Latest NAV date", value: "", caption: "AMFI · daily NAV", Icon: Activity },
  { title: "Disclosure status", value: "Not connected", caption: "Holdings data · Phase 2", Icon: ShieldCheck },
];
const benchmarks: { name: string; Icon: typeof ArrowUpRight }[] = [
  { name: "NIFTY 50", Icon: ArrowUpRight }, { name: "NIFTY 500", Icon: ArrowDownRight },
];

export default async function Home() {
  const { funds, updatedAt, totalCount, error } = await getFunds();
  return <div className="min-h-screen lg:flex">
    <aside className="hidden w-[248px] shrink-0 border-r border-line bg-white px-4 py-6 lg:block">
      <Link href="/" className="mb-9 flex items-center gap-3 px-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand text-white"><BarChart3 size={20}/></span><span className="text-lg font-bold tracking-tight">fundscope<span className="text-brand">.</span><small className="mt-0.5 block text-[10px] font-medium uppercase tracking-[.2em] text-muted">Investor intelligence</small></span></Link>
      {nav.map(section => <div key={section.group} className="mb-7"><p className="mb-2 px-3 text-[10px] font-bold tracking-[.16em] text-slate-400">{section.group}</p>{section.items.map(([label, Icon, active]) => <a key={label} href={label === "Fund Comparison" ? "/fund-comparison" : label === "Direct vs Regular" ? "/direct-vs-regular" : label === "Rolling Returns" ? "/rolling-returns" : label === "Stock Activity" ? "/stock-activity" : label === "Fund Explorer" ? "#fund-explorer" : "#"} className={`mb-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium ${active ? "bg-emerald-50 text-brand" : "text-slate-600 hover:bg-slate-50"}`}><Icon size={17}/>{label}{label === "Watchlist" && <span className="ml-auto rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px]">0</span>}</a>)}</div>)}
      <div className="mt-16 rounded-xl border border-line bg-slate-50 p-4"><ShieldCheck size={17} className="mb-2 text-brand"/><p className="text-xs font-semibold">Built on verified sources</p><p className="mt-1 text-[11px] leading-relaxed text-muted">Data provenance is shown with every dataset.</p></div>
    </aside>
    <main className="min-w-0 flex-1">
      <header className="flex h-[68px] items-center justify-between border-b border-line bg-white px-5 md:px-8"><div><p className="text-xs text-muted">Monday, 7 December 2026</p><p className="text-sm font-semibold">Your investment workspace</p></div><div className="flex items-center gap-3"><button className="rounded-full p-2 text-slate-500 hover:bg-slate-50"><Bell size={18}/></button><Link href="/login" className="flex items-center gap-2 rounded-full border border-line py-1.5 pl-1.5 pr-3"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#e6f4ef] text-xs font-semibold text-brand">I</span><span className="hidden text-xs font-medium sm:block">Sign in</span><ChevronDown size={14}/></Link></div></header>
      <div className="mx-auto max-w-[1440px] px-5 py-7 md:px-8 md:py-9">
        <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-2 text-xs font-semibold uppercase tracking-[.13em] text-brand">MONDAY, 7 DECEMBER 2026</p><h1 className="text-[26px] font-semibold tracking-tight md:text-3xl">Good morning<span className="text-brand">.</span></h1><p className="mt-1.5 text-sm text-muted">A clearer view of India’s mutual fund landscape.</p></div><div className="flex gap-2"><button className="flex items-center gap-2 rounded-lg border border-line bg-white px-3.5 py-2.5 text-xs font-semibold shadow-card"><SlidersHorizontal size={15}/> Filters</button><Link href="#fund-explorer" className="rounded-lg bg-brand px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-800">Explore funds</Link></div></div>
        {error && <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"><CircleHelp className="mt-0.5 shrink-0" size={18}/><p>{error}</p></div>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map(({ title, value, caption, Icon }) => <article key={title} className="rounded-xl border border-line bg-white p-5 shadow-card"><div className="flex items-start justify-between"><p className="text-xs font-medium text-muted">{title}</p><span className="rounded-lg bg-slate-50 p-2 text-slate-500"><Icon size={16}/></span></div><p className="mt-3 text-2xl font-semibold tracking-tight">{title === "Schemes tracked" ? totalCount ? totalCount.toLocaleString("en-IN") : "—" : title === "Latest NAV date" ? fmt(updatedAt) : value}</p><p className="mt-1 text-[11px] text-muted">{caption}</p></article>)}
        </div>
        <div className="mt-5 grid gap-5 xl:grid-cols-[1.55fr_1fr]">
          <FundExplorer initialFunds={funds.slice(0, 8)} updatedAt={updatedAt}/>
          <div className="space-y-5"><section className="rounded-xl border border-line bg-white p-5 shadow-card"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-sm font-semibold">Market pulse</h2><p className="mt-1 text-xs text-muted">Benchmark data source not configured</p></div><span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] text-muted">—</span></div><div className="grid grid-cols-2 gap-3">{benchmarks.map(({name,Icon})=><div key={name} className="rounded-lg border border-line p-3"><p className="text-[10px] text-muted">{name}</p><div className="mt-2 flex items-center gap-1 text-sm font-semibold text-slate-500"><Icon size={14}/>—</div><p className="mt-1 text-[10px] text-muted">No benchmark feed</p></div>)}</div></section>
            <section className="rounded-xl border border-line bg-white p-5 shadow-card"><div className="flex items-center gap-2"><Sparkles size={16} className="text-brand"/><h2 className="text-sm font-semibold">Insights at a glance</h2></div><div className="mt-4 space-y-3"><div className="rounded-lg bg-slate-50 p-3.5"><p className="text-xs font-medium">Portfolio overlap analysis</p><p className="mt-1 text-[11px] leading-relaxed text-muted">Compare 2–6 funds to see shared stock exposure. Holdings disclosures will be added in Phase 2.</p></div><div className="rounded-lg bg-slate-50 p-3.5"><p className="text-xs font-medium">Monthly activity tracker</p><p className="mt-1 text-[11px] leading-relaxed text-muted">AMFI portfolio disclosure collection is not connected yet. No activity figures are estimated.</p></div></div><div className="mt-4 flex items-center gap-1 text-[10px] text-muted"><ShieldCheck size={13} className="text-brand"/> Metrics will include source and disclosure dates</div></section></div>
        </div>
        <footer className="mt-8 rounded-lg border border-line bg-white px-4 py-3 text-[10px] leading-relaxed text-muted">Mutual fund investments are subject to market risks. Past performance is not indicative of future returns. This platform provides research and informational tools only, not investment advice. Verify all scheme information against official AMC and AMFI disclosures before investing.</footer>
      </div>
    </main>
  </div>;
}
