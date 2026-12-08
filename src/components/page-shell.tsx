/** Shared frame for the inner pages: an indigo title band above the content. */
export function PageShell({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen pb-20">
      <div className="bg-night text-white">
        <div className="mx-auto max-w-7xl px-5 pb-24 pt-14 md:px-8">
          <h1 className="rise max-w-3xl text-4xl font-bold md:text-6xl">{title}</h1>
          <p className="rise mt-4 max-w-xl text-base text-white/70 [animation-delay:.1s]">{intro}</p>
        </div>
      </div>
      <div className="rise relative mx-auto -mt-12 max-w-7xl px-5 [animation-delay:.18s] md:px-8">{children}</div>
      <p className="mx-auto mt-14 max-w-7xl px-5 text-xs text-muted md:px-8">
        Mutual fund investments are subject to market risks. Fundscope is a research tool, not investment advice.
      </p>
    </main>
  );
}
