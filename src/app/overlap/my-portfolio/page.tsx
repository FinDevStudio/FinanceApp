import { PageShell } from "@/components/page-shell";
import { MyCasPortfolio } from "./tool";

export const dynamic = "force-dynamic";

export default function MyPortfolioPage() {
  return <PageShell title="My portfolio" intro="Upload your CAMS or KFintech statement to see what you hold, what it is worth and where it overlaps.">
    <MyCasPortfolio />
  </PageShell>;
}
