import type { Metadata } from "next";
import { FundResearchPage, fundMetadata } from "@/lib/fund-research-page";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  return fundMetadata(code, "/etfs", true);
}

export default async function EtfDetails({ params }: Props) {
  const { code } = await params;
  return <FundResearchPage code={code} routePrefix="/etfs" requireEtf />;
}
