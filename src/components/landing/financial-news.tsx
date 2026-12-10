import Link from "next/link";
import { NewsList } from "@/components/news-list";

export function FinancialNews() {
  return (
    <section className="bg-canvas" aria-labelledby="financial-news-title">
      <div className="mx-auto max-w-7xl px-5 pb-24 md:px-8">
        <h2 id="financial-news-title" className="mb-8 text-4xl md:text-6xl">What moved today</h2>
        <NewsList limit={6} />
        <Link href="/news" className="btn-primary mt-8">All the news</Link>
      </div>
    </section>
  );
}
