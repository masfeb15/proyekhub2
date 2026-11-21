import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { canAccess } from "@/lib/nav";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Catat" };

export default async function Page() {
  const s = await getSessionProfile();
  if (!s?.profile || !canAccess(s.profile.role, "/catat")) redirect("/");
  return <ComingSoon title="Catat" tonggak={3} description="Input progres mingguan, catatan lapangan, kendala, dan foto dari HP." />;
}
