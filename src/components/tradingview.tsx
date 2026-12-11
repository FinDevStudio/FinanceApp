"use client";
import { useEffect, useRef, useState } from "react";

/**
 * A free TradingView widget. The data stays on TradingView: we neither fetch nor store it.
 * Their terms require the attribution to remain as designed.
 */
export function TradingView({ widget, symbol, height, config = {} }: { widget: "symbol-info" | "advanced-chart" | "financials" | "symbol-profile"; symbol: string; height: number; config?: Record<string, unknown> }) {
  const holder = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState<"light" | "dark" | null>(null);
  const settings = JSON.stringify(config);

  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    read();
    const watch = new MutationObserver(read);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const box = holder.current;
    if (!box || !theme) return;
    const inner = document.createElement("div");
    inner.className = "tradingview-widget-container__widget";
    const script = document.createElement("script");
    script.src = `https://s3.tradingview.com/external-embedding/embed-widget-${widget}.js`;
    script.async = true;
    script.textContent = JSON.stringify({ symbol: `BSE:${symbol}`, width: "100%", height, colorTheme: theme, theme, locale: "en", isTransparent: true, ...JSON.parse(settings) });
    box.replaceChildren(inner, script);
    return () => box.replaceChildren();
  }, [widget, symbol, height, theme, settings]);

  return (
    <div>
      <div ref={holder} className="tradingview-widget-container" style={{ minHeight: height }} />
      <p className="mt-1 text-[11px] text-muted"><a href={`https://www.tradingview.com/symbols/BSE-${symbol}/`} target="_blank" rel="noopener nofollow" className="text-brand">{symbol} on TradingView</a></p>
    </div>
  );
}
