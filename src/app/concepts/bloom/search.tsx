"use client";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import styles from "./bloom.module.css";

type Row = { scheme_code: number | string; scheme_name: string; nav_date: string | null; plan_type: string | null; option_type: string | null; amc_name: string | null };
export type Match = { code: string; name: string; house: string };

function rank(rows: Row[], words: string[]): Match[] {
  const newest = rows.reduce((max, r) => ((r.nav_date ?? "") > max ? r.nav_date! : max), "");
  const cutoff = newest ? new Date(Date.parse(newest) - 20 * 86_400_000).toISOString().slice(0, 10) : "";
  const seen = new Set<string>();
  return rows
    // Payout plans and schemes whose prices have stopped would make misleading trees.
    .filter((r) => r.option_type !== "IDCW" && (r.nav_date ?? "") >= cutoff && words.every((w) => `${r.scheme_name} ${r.amc_name ?? ""}`.toLowerCase().includes(w)))
    .map((r) => ({
      code: String(r.scheme_code),
      name: r.plan_type === "Regular" ? `${r.scheme_name} (Regular)` : r.scheme_name,
      house: r.amc_name ?? "",
      order: (r.plan_type === "Regular" ? 1000 : 0) + (r.scheme_name.toLowerCase().startsWith(words[0]) ? 0 : 200) + r.scheme_name.length,
    }))
    .sort((a, b) => a.order - b.order)
    .filter((r) => !seen.has(r.name) && seen.add(r.name))
    .slice(0, 6);
}

async function find(text: string, signal: AbortSignal) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const ask = async (q: string) => {
    const response = await fetch(`/api/funds?q=${encodeURIComponent(q)}&limit=500`, { signal });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return rank(body.data as Row[], words);
  };
  const exact = await ask(text);
  // "parag flexi" is not one run of letters in any name, so look up the first word and filter.
  return exact.length || words.length < 2 ? exact : ask(words[0]);
}

export function Search({ onPick }: { onPick: (code: string, name: string) => void }) {
  const [text, setText] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [problem, setProblem] = useState("");
  const [active, setActive] = useState(0);
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const query = text.trim();
    setProblem("");
    if (query.length < 3) { setMatches(null); return; }
    const abort = new AbortController();
    const wait = window.setTimeout(() => {
      find(query, abort.signal)
        .then((found) => { setMatches(found); setActive(0); })
        .catch(() => { if (!abort.signal.aborted) { setMatches(null); setProblem("Search is not working right now. Try again."); } });
    }, 260);
    return () => { window.clearTimeout(wait); abort.abort(); };
  }, [text]);

  const choose = (match: Match) => {
    setText("");
    setMatches(null);
    box.current?.blur();
    onPick(match.code, match.name);
  };

  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape") { setText(""); setMatches(null); }
    if (!matches?.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => (i + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
    }
    if (event.key === "Enter") { event.preventDefault(); choose(matches[active]); }
  };

  const open = Boolean(matches);
  return (
    <div className={styles.search}>
      <input ref={box} type="text" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={keys}
        role="combobox" aria-label="Find your fund" aria-expanded={open} aria-controls="bloom-matches" aria-autocomplete="list"
        aria-activedescendant={matches?.length ? `bloom-match-${active}` : undefined}
        placeholder="Type your fund’s name" autoComplete="off" spellCheck={false} />
      {matches && (
        <ul id="bloom-matches" role="listbox" className={styles.matches}>
          {matches.map((m, i) => (
            <li key={m.code} id={`bloom-match-${i}`} role="option" aria-selected={i === active} onPointerEnter={() => setActive(i)} onClick={() => choose(m)}>
              {m.name}
              <small>{m.house}</small>
            </li>
          ))}
          {!matches.length && <li role="presentation">No fund matches “{text.trim()}”. Try fewer words.</li>}
        </ul>
      )}
      {problem && <p role="alert" className={styles.status}>{problem}</p>}
    </div>
  );
}
