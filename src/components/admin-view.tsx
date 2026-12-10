"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { PageShell } from "@/components/page-shell";
import type { AdminData } from "@/lib/admin-data";
import { day, indiaTime } from "@/lib/format";

const tone: Record<string, string> = { succeeded: "bg-up/15 text-up", failed: "bg-down/15 text-down", running: "bg-sun/25 text-gold" };
const Status = ({ value }: { value: string }) => <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tone[value] ?? "bg-canvas text-muted"}`}>{value}</span>;

export function AdminView({ data }: { data: AdminData }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [adminMessage, setAdminMessage] = useState("");

  async function runNow(job: string, label: string) {
    setBusy(job); setMessage(`Updating ${label.toLowerCase()}. This can take a minute or two.`);
    try {
      const response = await fetch("/api/admin/jobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ job }) });
      const body = await response.json();
      setMessage(response.ok ? `${label}: done, ${body.written} saved.` : `${label}: ${body.error}`);
    } catch {
      setMessage(`${label}: no answer. Check the list below in a minute.`);
    }
    setBusy(""); router.refresh();
  }

  async function addAdmin(event: FormEvent) {
    event.preventDefault();
    setAdminMessage("");
    const response = await fetch("/api/admin/users", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
    const body = await response.json();
    setAdminMessage(response.ok ? body.message : body.error);
    if (response.ok) { setEmail(""); setPassword(""); router.refresh(); }
  }

  async function removeAdmin(id: string, who: string) {
    if (!confirm(`Remove admin access for ${who}? Their account stays.`)) return;
    const response = await fetch(`/api/admin/users?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    setAdminMessage(response.ok ? "Admin access removed." : (await response.json()).error);
    router.refresh();
  }

  return (
    <PageShell title="Admin" intro="When each kind of data was last pulled, and who can manage the site."
      action={<div className="flex gap-2"><Link href="/dashboard" className="btn bg-onband text-band">My dashboard</Link><Link href="/admin/ipo" className="btn border border-onband/30">Edit IPOs</Link><Link href="/admin/learn" className="btn border border-onband/30">Learning content</Link><Link href="/admin/credit-cards" className="btn border border-onband/30">Credit cards</Link></div>}>
      {data.warnings.length > 0 && <ul className="mb-4 space-y-2">{data.warnings.map((w) => <li key={w} className="rounded-2xl border border-sun bg-sun/15 p-3 text-sm">{w}</li>)}</ul>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {data.counts.map((c) => <div key={c.label} className="panel p-4"><p className="text-xs font-semibold text-muted">{c.label}</p><p className="font-display text-3xl font-bold tabular-nums">{c.value}</p></div>)}
      </div>

      <section className="panel mt-6 overflow-hidden">
        <h2 className="border-b border-line p-5 text-xl">Data updates</h2>
        {message && <p role="status" className="border-b border-line bg-canvas px-5 py-3 text-sm">{message}</p>}
        <ul className="divide-y divide-line">
          {data.jobs.map((j) => (
            <li key={j.name} className="grid gap-2 px-5 py-4 md:grid-cols-[1.4fr_1.2fr_1.2fr_auto] md:items-center">
              <div><p className="font-semibold">{j.label}</p><p className="text-xs text-muted">{j.when}</p></div>
              <div className="text-sm"><p className="text-xs text-muted">Last successful pull</p><p className="font-semibold">{j.lastSuccess ? indiaTime(j.lastSuccess) : "Never"}</p></div>
              <div className="min-w-0 text-sm">
                {j.last ? <><Status value={j.last.status} /> <span className="text-xs text-muted">{indiaTime(j.last.started_at)}, {j.last.records_written} saved</span>{j.last.error_message && <p className="mt-1 break-words text-xs text-down">{j.last.error_message}</p>}</> : <span className="text-xs text-muted">Not run yet</span>}
              </div>
              <button type="button" disabled={Boolean(busy)} onClick={() => runNow(j.name, j.label)} className="btn border border-line py-2 disabled:opacity-50">{busy === j.name ? "Running…" : "Run now"}</button>
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-2 lg:items-start">
        <section className="panel p-5">
          <h2 className="text-xl">How fresh the data is</h2>
          <dl className="mt-3 divide-y divide-line">
            {data.freshness.map((f) => <div key={f.label} className="flex justify-between gap-3 py-2.5 text-sm"><dt className="text-muted">{f.label}</dt><dd className="font-semibold">{!f.value ? "None yet" : f.kind === "day" ? day(f.value) : indiaTime(f.value)}</dd></div>)}
          </dl>
        </section>

        <section className="panel p-5">
          <h2 className="text-xl">Admins</h2>
          <ul className="mt-3 divide-y divide-line">
            {data.admins.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="min-w-0 truncate">{a.email}</span>
                {a.me ? <span className="text-xs text-muted">You</span> : <button type="button" onClick={() => removeAdmin(a.id, a.email)} className="font-semibold text-ember">Remove</button>}
              </li>
            ))}
          </ul>
          <form onSubmit={addAdmin} className="mt-4 space-y-3 border-t border-line pt-4">
            <label className="block text-sm font-semibold">Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="field mt-1.5 font-normal" autoComplete="off" /></label>
            <label className="block text-sm font-semibold">Password, only for a new account<input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="field mt-1.5 font-normal" autoComplete="new-password" /></label>
            <button className="btn-primary">Add admin</button>
            {adminMessage && <p role="status" className="rounded-xl bg-canvas p-3 text-sm">{adminMessage}</p>}
          </form>
        </section>
      </div>

      <section className="panel mt-6 overflow-x-auto">
        <h2 className="border-b border-line p-5 text-xl">Recent activity</h2>
        <table className="w-full min-w-[36rem] text-sm">
          <thead><tr className="text-left text-xs text-muted"><th className="px-5 py-2 font-semibold">Started</th><th className="py-2 font-semibold">Update</th><th className="py-2 font-semibold">Result</th><th className="px-5 py-2 text-right font-semibold">Saved</th></tr></thead>
          <tbody>
            {data.recent.map((r, i) => <tr key={`${r.started_at}-${i}`} className="border-t border-line"><td className="px-5 py-2.5 tabular-nums">{indiaTime(r.started_at)}</td><td>{r.job_name}</td><td><Status value={r.status} /></td><td className="px-5 text-right tabular-nums">{r.records_written}</td></tr>)}
          </tbody>
        </table>
      </section>
    </PageShell>
  );
}
