import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Alert" };

export default function Page() {
  return <ComingSoon title="Alert" tonggak={4} description="Daftar alert aktif dan riwayat, dengan filter level dan proyek." />;
}
