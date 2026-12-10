import type { Metadata } from "next";
import { FundResearchPage, fundMetadata } from "@/lib/fund-research-page";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  return fundMetadata(code);
}

export default async function Fund({ params }: Props) {
  const { code } = await params;
  return <FundResearchPage code={code} />;
}
