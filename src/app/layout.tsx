import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Fundscope — Mutual Fund Intelligence", description: "Clear, source-backed intelligence for Indian mutual fund investors." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
