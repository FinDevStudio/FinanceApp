"use client";
import { Moon, Sun } from "lucide-react";
import { useRef } from "react";
import { inkSpread } from "./ink-spread";

/** Changes between light and dark. The new theme is uncovered by ink spreading from the button. */
export function ThemeSwitch() {
  const busy = useRef(false);

  async function change(button: HTMLElement) {
    if (busy.current) return;
    const root = document.documentElement;
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    const apply = () => {
      root.dataset.theme = next;
      try {
        localStorage.setItem("theme", next);
      } catch {
        // Storage is blocked, so the choice lasts only for this page.
      }
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();

    busy.current = true;
    const box = button.getBoundingClientRect();
    try {
      await inkSpread(box.left + box.width / 2, box.top + box.height / 2, apply);
    } finally {
      busy.current = false;
    }
  }

  return (
    <button type="button" onClick={(e) => change(e.currentTarget)} aria-label="Switch between light and dark theme" title="Light or dark"
      className="grid size-9 place-items-center rounded-full border border-current/20 transition-transform hover:rotate-12">
      <Moon className="theme-moon size-4" aria-hidden />
      <Sun className="theme-sun size-4" aria-hidden />
    </button>
  );
}
