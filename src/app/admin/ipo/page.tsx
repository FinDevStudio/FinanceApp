"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { PageShell } from "@/components/page-shell";
import { createClient } from "@/lib/supabase/client";

const FIELDS: [string, string, "text" | "date" | "number"][] = [
  ["name", "Company name", "text"], ["symbol", "Symbol", "text"],
  ["open_date", "Opens", "date"], ["close_date", "Closes", "date"],
  ["allotment_date", "Allotment", "date"], ["listing_date", "Listing", "date"],
  ["price_min", "Price band, low (₹)", "number"], ["price_max", "Price band, high (₹)", "number"],
  ["lot_size", "Lot size (shares)", "number"], ["min_amount", "Minimum amount (₹)", "number"],
  ["issue_size", "Issue size", "text"], ["info_url", "Official link (https://)", "text"],
  ["sub_qib", "QIB, times subscribed", "number"], ["sub_nii", "NII, times subscribed", "number"],
  ["sub_retail", "Retail, times subscribed", "number"], ["sub_total", "Overall, times subscribed", "number"],
  ["rumoured_premium", "Rumoured grey market premium (₹, optional)", "number"],
  ["listing_price", "Listing price (₹)", "number"], ["latest_market_price", "Last recorded price (₹)", "number"],
  ...[1, 2, 3].flatMap((i): [string, string, "text" | "number"][] => [
    [`fin_year_${i}`, `Results ${i}: year (e.g. FY26)`, "text"], [`fin_revenue_${i}`, `Results ${i}: revenue (₹ crore)`, "number"], [`fin_profit_${i}`, `Results ${i}: profit (₹ crore)`, "number"],
  ]),
];

type Row = Record<string, unknown> & { financials?: { year: string; revenue: number | null; profit: number | null }[] | null };

function toForm({ financials, ...row }: Row) {
  const form = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v == null ? "" : String(v)]));
  (financials ?? []).forEach((r, i) => Object.assign(form, { [`fin_year_${i + 1}`]: r.year, [`fin_revenue_${i + 1}`]: String(r.revenue ?? ""), [`fin_profit_${i + 1}`]: String(r.profit ?? "") }));
  if (financials?.length) form.had_financials = "1";
  return form;
}

export default function IpoAdmin() {
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [find, setFind] = useState("");

  const load = useCallback(async () => {
    const { data } = await createClient().from("ipos").select("*").order("close_date", { ascending: false, nullsFirst: true }).limit(1000);
    setRows((data ?? []) as Row[]);
  }, []);

  useEffect(() => {
    fetch("/api/admin/ipo").then((r) => r.json()).then((x) => setAdmin(Boolean(x.admin))).catch(() => setAdmin(false));
    load();
  }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/admin/ipo", { method: "POST", body: JSON.stringify(form) });
    const body = await response.json();
    if (!response.ok) return setMessage(body.error);
    setForm({}); setMessage("Saved."); load();
  }

  async function remove(id: string, name: string) {
    if (!confirm(`Delete ${name}? This cannot be undone.`)) return;
    const response = await fetch(`/api/admin/ipo?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    setMessage(response.ok ? "Deleted." : (await response.json()).error);
    load();
  }

  return (
    <PageShell title="Manage IPOs" intro="Type in what no free service provides: upcoming issues, the QIB, NII and retail split, listing price, company results and any grey market premium.">
      {admin !== true ? (
        <p className="panel p-6 text-sm">{admin === null ? "Checking your access…" : "Sign in as an admin to use this page."}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_20rem] lg:items-start">
          <form onSubmit={save} className="panel grid gap-4 p-6 sm:grid-cols-2">
            <h2 className="text-2xl font-bold sm:col-span-2">{form.id ? `Edit ${form.name}` : "Add an IPO"}</h2>
            {FIELDS.map(([key, label, type]) => (
              <label key={key} className="block text-sm font-semibold">{label}
                <input type={type} step="any" required={key === "name"} value={form[key] ?? ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="field mt-1.5 font-normal" />
              </label>
            ))}
            <label className="block text-sm font-semibold">Board
              <select value={form.kind ?? "Mainboard"} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="field mt-1.5 font-normal"><option>Mainboard</option><option>SME</option></select>
            </label>
            <div className="flex gap-3 sm:col-span-2">
              <button className="btn-primary">{form.id ? "Save changes" : "Add IPO"}</button>
              {form.id && <button type="button" onClick={() => setForm({})} className="btn border border-line">Cancel</button>}
            </div>
            {message && <p role="status" className="rounded-xl bg-canvas p-3 text-sm sm:col-span-2">{message}</p>}
          </form>
          <section className="panel p-4">
            <h2 className="mb-2 text-lg font-bold">Saved</h2>
            <input aria-label="Find a saved IPO" className="field mb-2 py-2" placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} />
            {!rows.length && <p className="text-sm text-muted">Nothing yet.</p>}
            <ul className="divide-y divide-line">
              {rows.filter((row) => String(row.name).toLowerCase().includes(find.toLowerCase())).slice(0, 100).map((row) => (
                <li key={String(row.id)} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 truncate">{String(row.name)}</span>
                  <span className="flex shrink-0 gap-3 font-semibold">
                    <button className="text-brand" onClick={() => { setForm(toForm(row)); setMessage(""); }}>Edit</button>
                    <button className="text-ember" onClick={() => remove(String(row.id), String(row.name))}>Delete</button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </PageShell>
  );
}
