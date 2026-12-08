export type NavPoint = { date: string; nav: number };
export type NavFund = { id: string; name: string; navs: NavPoint[] };

/** Exact-date alignment avoids carrying values across missing NAV observations or fund inceptions. */
export function historicalPortfolio(funds: NavFund[], allocation: Record<string, number>, periodDays = 365 * 5) {
  if (funds.length < 1 || funds.some(f => !f.navs.length)) return { points: [], rolling: [], metrics: [] as { id: string; name: string; returnPct: number; volatility: number; contribution: number }[] };
  const maps = funds.map(f => new Map(f.navs.filter(p => p.nav > 0).map(p => [p.date, p.nav])));
  const dates = [...maps[0].keys()].filter(d => maps.every(m => m.has(d))).sort();
  if (dates.length < 2) return { points: [], rolling: [], metrics: [] as { id: string; name: string; returnPct: number; volatility: number; contribution: number }[] };
  const last = Date.parse(`${dates.at(-1)}T00:00:00Z`), cutoff = last - periodDays * 86400000;
  const selected = dates.filter(d => Date.parse(`${d}T00:00:00Z`) >= cutoff);
  if (selected.length < 2) return { points: [], rolling: [], metrics: [] as { id: string; name: string; returnPct: number; volatility: number; contribution: number }[] };
  const weightSum = funds.reduce((n, f) => n + Math.max(0, allocation[f.id] ?? 0), 0);
  if (!weightSum) return { points: [], rolling: [], metrics: [] as { id: string; name: string; returnPct: number; volatility: number; contribution: number }[] };
  const weights = funds.map(f => Math.max(0, allocation[f.id] ?? 0) / weightSum);
  const first = selected[0];
  const points = selected.map(date => ({ date, value: funds.reduce((sum, f, i) => sum + weights[i] * Number(maps[i].get(date)) / Number(maps[i].get(first)) * 100, 0) }));
  const dailyReturns = (values: { date: string; value: number }[]) => values.slice(1).flatMap((p, i) => {
    const days = (Date.parse(`${p.date}T00:00:00Z`) - Date.parse(`${values[i].date}T00:00:00Z`)) / 86400000;
    if (!(days > 0 && days <= 5)) return [];
    return [(p.value / values[i].value) ** (1 / days) - 1];
  }).filter(Number.isFinite);
  const returns = dailyReturns(points);
  const years = (Date.parse(`${selected.at(-1)}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / (365.2425 * 86400000);
  const mean = returns.reduce((s, v) => s + v, 0) / Math.max(1, returns.length);
  const volatility = returns.length > 1 ? Math.sqrt(returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (returns.length - 1)) * Math.sqrt(252) * 100 : 0;
  const rolling = points.slice(252).map((p, i) => ({ date: p.date, returnPct: (p.value / points[i].value - 1) * 100 }));
  const metrics = funds.map((f, i) => {
    const navs = maps[i], ret = (Number(navs.get(selected.at(-1)!)) / Number(navs.get(first)) - 1) * 100;
    const fundReturns = dailyReturns(selected.map(date=>({date,value:Number(navs.get(date))})));
    const fundMean=fundReturns.reduce((s,v)=>s+v,0)/Math.max(1,fundReturns.length);
    const fundVol=fundReturns.length>1?Math.sqrt(fundReturns.reduce((s,r)=>s+(r-fundMean)**2,0)/(fundReturns.length-1))*Math.sqrt(252)*100:0;
    return { id: f.id, name: f.name, returnPct: years > 0 ? ((Number(navs.get(selected.at(-1)!)) / Number(navs.get(first))) ** (1 / years) - 1) * 100 : ret, volatility: fundVol, contribution: ret * weights[i] };
  });
  let peak=points[0].value, maxDrawdown=0;
  for(const p of points){peak=Math.max(peak,p.value);maxDrawdown=Math.min(maxDrawdown,(p.value/peak-1)*100);}
  const totalReturn=points.at(-1)!.value-100;
  const annualizedReturn=years>0?((points.at(-1)!.value/100)**(1/years)-1)*100:totalReturn;
  return { points, rolling, metrics, asOf: selected.at(-1), start: first, observations: selected.length, maxDrawdown, annualizedReturn, volatility };
}

export type SimulationFund = { id: string; amount: number; sip: number };
export function simulateInvestments(funds: SimulationFund[], months: number, annualRatePct: number) {
  const rate = Math.max(-0.99, Number.isFinite(annualRatePct) ? annualRatePct / 100 : 0), monthly = (1 + rate) ** (1 / 12) - 1;
  months = Math.max(0, Math.min(480, Math.floor(Number.isFinite(months) ? months : 0)));
  let totalInvested = 0;
  const values = new Map(funds.map(f => [f.id, 0]));
  const series = [{ month: 0, invested: 0, value: 0 }];
  for (let m = 1; m <= months; m++) {
    let portfolio = 0;
    for (const fund of funds) {
      const old = (values.get(fund.id) ?? 0) + Math.max(0, fund.amount) * (m === 1 ? 1 : 0) + Math.max(0, fund.sip);
      const next = old * (1 + monthly);
      values.set(fund.id, next); portfolio += next;
    }
    totalInvested += funds.reduce((s, f) => s + Math.max(0, f.sip), 0) + (m === 1 ? funds.reduce((s, f) => s + Math.max(0, f.amount), 0) : 0);
    series.push({ month: m, invested: totalInvested, value: portfolio });
  }
  return { invested: totalInvested, value: series.at(-1)?.value ?? 0, gain: (series.at(-1)?.value ?? 0) - totalInvested, series,
    contributions: funds.map(f => ({ id: f.id, value: values.get(f.id) ?? 0, invested: Math.max(0, f.amount) + Math.max(0, f.sip) * months })) };
}

export function portfolioAlerts(input: { funds: { id: string; name: string; allocation: number; holdingsCount: number }[]; stocks: { name: string; exposure: number; affected: string[] }[]; sectors: { sector: string; exposure: number; affected: string[] }[]; overlaps: { a: string; b: string; percent: number }[]; month: string; now?: Date }) {
  const [year, monthNumber] = input.month.split("-").map(Number);
  const date = year && monthNumber ? new Date(Date.UTC(year, monthNumber, 0)) : new Date(Number.NaN);
  const now = input.now ?? new Date();
  const age = Number.isFinite(date.getTime()) ? Math.floor((now.getTime() - date.getTime()) / 86400000) : null;
  const alerts: { severity: "high" | "medium" | "info"; title: string; explanation: string; affected: string[]; figure: string }[] = [];
  for (const s of input.stocks) if (s.exposure >= 10) alerts.push({ severity: s.exposure >= 15 ? "high" : "medium", title: `High exposure to ${s.name}`, explanation: "This stock's weighted exposure is above the 10% review threshold used by this alert.", affected: s.affected, figure: `${s.exposure.toFixed(1)}%` });
  for (const s of input.sectors) if (s.exposure >= 25) alerts.push({ severity: s.exposure >= 35 ? "high" : "medium", title: `Sector concentration: ${s.sector}`, explanation: "This sector's weighted exposure is above the 25% review threshold.", affected: s.affected, figure: `${s.exposure.toFixed(1)}%` });
  for (const p of input.overlaps) if (p.percent >= 25) alerts.push({ severity: p.percent >= 40 ? "high" : "medium", title: "Significant fund overlap", explanation: "The shared positive equity weights exceed the overlap review threshold.", affected: [input.funds.find(f => f.id === p.a)?.name ?? p.a, input.funds.find(f => f.id === p.b)?.name ?? p.b], figure: `${p.percent.toFixed(1)}%` });
  for (const f of input.funds) {
    const related=input.overlaps.filter(p=>p.a===f.id||p.b===f.id);
    if(related.length&&related.reduce((s,p)=>s+p.percent,0)/related.length>=65) alerts.push({severity:"medium",title:`Limited diversification from ${f.name}`,explanation:"Its average pairwise shared-stock weight with the other selected funds is at least 65%; the additional stock diversification may be limited.",affected:[f.name,...related.map(p=>input.funds.find(x=>x.id===(p.a===f.id?p.b:p.a))?.name??"Selected fund")],figure:`${(related.reduce((s,p)=>s+p.percent,0)/related.length).toFixed(1)}% average overlap`});
  }
  for (const f of input.funds) if (f.allocation > 50) alerts.push({ severity: "medium", title: `Large allocation to ${f.name}`, explanation: "This fund exceeds the 50% allocation review threshold you can use to check single-fund concentration.", affected: [f.name], figure: `${f.allocation.toFixed(1)}%` });
  if (age !== null && age > 45) alerts.push({ severity: age > 75 ? "high" : "medium", title: "Holdings disclosure may be stale", explanation: "The latest local portfolio reporting month is older than 45 days.", affected: input.funds.map(f => f.name), figure: `${age} days since month start` });
  for (const f of input.funds) if (!f.holdingsCount) alerts.push({ severity: "info", title: `Holdings unavailable for ${f.name}`, explanation: "No comparable positive equity positions were found in the selected local disclosure.", affected: [f.name], figure: input.month });
  if (!alerts.length) alerts.push({ severity: "info", title: "No concentration rules triggered", explanation: "None of the displayed holdings crossed the stated review thresholds.", affected: input.funds.map(f => f.name), figure: input.month });
  return alerts.map(a => ({ ...a, reportMonth: input.month, investigate: "Review the underlying disclosed positions, your intended allocation, and the reporting date before making a decision." }));
}
