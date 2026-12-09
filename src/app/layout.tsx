import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import { SiteNav } from "@/components/site-nav";
import "./globals.css";

// The width axis lets headlines stretch wider as well as bolder.
const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });

export const metadata: Metadata = {
  title: "Fundscope: track Indian funds, gold and IPOs",
  description: "Mutual fund price history, gold rates, IPO dates and email alerts.",
};

// Runs before the page is painted, so a dark-theme visitor never sees a white flash.
const themeScript = `try{var t=localStorage.getItem("theme")}catch(e){}document.documentElement.dataset.theme=t||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={archivo.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <SiteNav />
        {children}
      </body>
    </html>
  );
}
