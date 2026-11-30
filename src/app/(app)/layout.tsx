import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/app-shell";
import { PhotoQueueProvider } from "@/components/catat/photo-queue-provider";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireProfile();

  // Lencana jumlah alert aktif (diselesaikan_pada kosong). Gagal membaca tidak boleh merusak halaman.
  const supabase = await createClient();
  const { count } = await supabase
    .from("alerts")
    .select("id", { count: "exact", head: true })
    .is("diselesaikan_pada", null);

  return (
    <PhotoQueueProvider>
      <AppShell profile={profile} alertCount={count ?? 0}>
        {children}
      </AppShell>
    </PhotoQueueProvider>
  );
}
