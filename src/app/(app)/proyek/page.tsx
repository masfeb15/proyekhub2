import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Proyek" };

export default function Page() {
  return <ComingSoon title="Proyek" tonggak={2} description="Daftar proyek, detail proyek, impor RAB, dan addendum." />;
}
