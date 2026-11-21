import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { canAccess } from "@/lib/nav";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Pengaturan" };

export default async function Page() {
  const s = await getSessionProfile();
  if (!s?.profile || !canAccess(s.profile.role, "/pengaturan")) redirect("/");
  return <ComingSoon title="Pengaturan" tonggak={5} description="Ambang alert, kalender libur, master data, pengguna, dan audit log." />;
}
