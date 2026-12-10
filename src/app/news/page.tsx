import { NewsList } from "@/components/news-list";
import { PageShell } from "@/components/page-shell";

export default function News() {
  return (
    <PageShell title="Market news" intro="The latest finance and stock market headlines from India and around the world.">
      <NewsList />
    </PageShell>
  );
}
