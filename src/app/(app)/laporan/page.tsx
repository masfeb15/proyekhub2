import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Laporan" };

export default function Page() {
  return <ComingSoon title="Laporan" tonggak={5} description="Sembilan laporan dengan ekspor Excel, PDF, dan CSV." />;
}
