"use client";
import { useEffect, useState } from "react";
import type { overlap } from "@/lib/core/overlap";

export type Choice = { id: string; name: string };
type Result = ReturnType<typeof overlap>;

function Picker({ label, colour, choices, value, onPick }: { label: string; colour: string; choices: Choice[]; value: Choice; onPick: (c: Choice) => void }) {
  const [text, setText] = useState<string | null>(null);
  const words = (text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const found = choices.filter((c) => words.every((w) => c.name.toLowerCase().includes(w))).slice(0, 8);
  const pick = (c: Choice) => { onPick(c); setText(null); (document.activeElement as HTMLElement | null)?.blur(); };

  return (
    <div className="relative">
      <label className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
        <span className={`h-3 w-3 rounded-full ${colour}`} />
        {label}
      </label>
      <input aria-label={label} className="field" value={text ?? value.name} placeholder="Type a fund name"
        onFocus={() => setText("")} onBlur={() => setText(null)} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && found[0]) pick(found[0]);
          if (e.key === "Escape") e.currentTarget.blur();
        }} />
      {text !== null && (
        <ul className="panel absolute z-20 mt-1 max-h-80 w-full overflow-auto py-1">
          {found.map((c) => (
            <li key={c.id}>
              <button type="button" className="block w-full px-3.5 py-2 text-left text-sm hover:bg-canvas"
                onMouseDown={(e) => e.preventDefault()} onClick={() => pick(c)}>{c.name}</button>
            </li>
          ))}
          {!found.length && <li className="px-3.5 py-2 text-sm text-muted">No fund by that name in the holdings loaded so far.</li>}
        </ul>
      )}
    </div>
  );
}

export function OverlapTool({ choices, first, second }: { choices: Choice[]; first: Choice; second: Choice }) {
  const [a, setA] = useState(first);
  const [b, setB] = useState(second);
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let current = true;
    setFailed(false);
    fetch(`/api/overlap?a=${encodeURIComponent(a.id)}&b=${encodeURIComponent(b.id)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data: Result) => { if (current) { setResult(data); setAll(false); } })
      .catch(() => { if (current) { setResult(null); setFailed(true); } });
    return () => { current = false; };
  }, [a.id, b.id]);

  const percent = result?.percent ?? 0;
  const apart = 130 * (1 - Math.min(100, percent) / 100);
  const most = Math.max(1, ...(result?.common ?? []).map((c) => Math.max(c.a, c.b)));
  const shown = result ? (all ? result.common : result.common.slice(0, 15)) : [];

  return (
    <div className="space-y-5">
      <div className="panel grid gap-4 p-5 md:grid-cols-2">
        <Picker label="First fund" colour="bg-cyan" choices={choices} value={a} onPick={setA} />
        <Picker label="Second fund" colour="bg-magenta" choices={choices} value={b} onPick={setB} />
      </div>

      {failed && <p role="alert" className="panel p-6 text-sm">Could not compare these two funds. Reload the page and try again.</p>}

      {result && (
        <>
          <div className="panel flex flex-col items-center gap-6 p-6 md:flex-row md:justify-center md:gap-14">
            <svg viewBox="0 0 300 170" className="w-72" aria-hidden>
              <circle cx={150 - apart / 2} cy="85" r="75" className="fill-cyan transition-all duration-700 [mix-blend-mode:multiply]" opacity="0.75" />
              <circle cx={150 + apart / 2} cy="85" r="75" className="fill-magenta transition-all duration-700 [mix-blend-mode:multiply]" opacity="0.65" />
            </svg>
            <div role="status" className="text-center md:text-left">
              <p className="font-display text-7xl font-bold tabular-nums">{percent.toFixed(1)}%</p>
              <p className="mt-1 font-semibold">overlap in shares</p>
              <p className="mt-2 text-sm text-muted">
                {result.common.length} companies in both. The first fund holds {result.countA}, the second {result.countB}.
              </p>
            </div>
          </div>

          <section className="panel overflow-hidden">
            <h2 className="border-b border-line p-5 text-xl font-bold">Companies both funds hold</h2>
            {!result.common.length && <p className="p-8 text-center text-sm text-muted">These two funds have no company in common.</p>}
            <ul className="divide-y divide-line">
              {shown.map((c) => (
                <li key={c.isin} className="grid items-center gap-2 px-5 py-3 md:grid-cols-[1fr_1.2fr_5rem]">
                  <span className="text-sm font-semibold">{c.name}</span>
                  <span className="space-y-1" aria-label={`${c.a.toFixed(2)}% of the first fund, ${c.b.toFixed(2)}% of the second`}>
                    {([[c.a, "bg-cyan"], [c.b, "bg-magenta"]] as const).map(([weight, colour]) => (
                      <span key={colour} className="flex items-center gap-2 text-xs tabular-nums text-muted">
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-canvas">
                          <span className={`grow-x block h-full rounded-full ${colour}`} style={{ width: `${(weight / most) * 100}%` }} />
                        </span>
                        <span className="w-12 text-right">{weight.toFixed(2)}%</span>
                      </span>
                    ))}
                  </span>
                  <span className="text-right text-sm font-bold tabular-nums">{c.shared.toFixed(2)}%</span>
                </li>
              ))}
            </ul>
            {result.common.length > 15 && (
              <button type="button" className="w-full border-t border-line p-4 text-sm font-semibold text-brand" onClick={() => setAll(!all)}>
                {all ? "Show fewer" : `Show all ${result.common.length}`}
              </button>
            )}
          </section>
          <p className="text-xs text-muted">Overlap adds up the smaller percentage for every company both funds hold. Debt, cash and derivatives are not counted.</p>
        </>
      )}
    </div>
  );
}
