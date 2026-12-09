"use client";
import Link from "next/link";
import styles from "./chrome.module.css";

/** The header the 3D designs share. `light` is for designs with a pale background. */
export function Header({ light = false }: { light?: boolean }) {
  return (
    <header className={styles.header} data-light={light || undefined} data-ui>
      <Link href="/" className={styles.brand}>fundscope</Link>
      <nav aria-label="Main">
        <Link href="/funds">Funds</Link>
        <Link href="/gold">Gold</Link>
        <Link href="/ipo">IPOs</Link>
        <Link href="/login" className={styles.signin}>Sign in</Link>
      </nav>
    </header>
  );
}

export function Legal() {
  return (
    <p className={styles.legal}>
      Funds shown are well-known ones picked by us, not a ranking or advice. Mutual fund investments are subject to market risks. Past performance does not indicate future returns. Fundscope is a research tool, not investment advice.
    </p>
  );
}
