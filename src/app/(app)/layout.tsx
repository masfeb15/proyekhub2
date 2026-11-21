import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/app-shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSessionProfile();
  if (!session) redirect("/login");
  if (!session.profile || !session.profile.is_active) redirect("/belum-aktif");

  // Lencana jumlah alert aktif (diselesaikan_pada kosong). Gagal membaca tidak boleh merusak halaman.
  const supabase = await createClient();
  const { count } = await supabase
    .from("alerts")
    .select("id", { count: "exact", head: true })
    .is("diselesaikan_pada", null);

  return (
    <AppShell profile={session.profile} alertCount={count ?? 0}>
      {children}
    </AppShell>
  );
}
