import type { Metadata } from "next";
import { AlertTriangle, FolderKanban, Siren } from "lucide-react";
import { getSessionProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/types";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Dashboard" };

async function countOf(table: string, filter?: (q: any) => any): Promise<number | null> {
  const supabase = await createClient();
  let q: any = supabase.from(table).select("*", { count: "exact", head: true });
  if (filter) q = filter(q);
  const { count, error } = await q;
  return error ? null : count ?? 0;
}

export default async function DashboardPage() {
  const session = await getSessionProfile();
  const profile = session!.profile!;
  const [proyek, alertAktif, kendala] = await Promise.all([
    countOf("projects"),
    countOf("alerts", (q) => q.is("diselesaikan_pada", null)),
    countOf("v_open_issues"),
  ]);

  const stats = [
    { label: "Proyek terdaftar", value: proyek, icon: FolderKanban },
    { label: "Alert aktif", value: alertAktif, icon: Siren },
    { label: "Kendala terbuka", value: kendala, icon: AlertTriangle },
  ];

  return (
    <>
      <PageHeader title={`Halo, ${profile.nama}`} description={`Masuk sebagai ${ROLE_LABEL[profile.role]}.`} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map(({ label, value, icon: Icon }) => (
          <Card key={label}>
            <CardContent className="flex items-center gap-3">
              <Icon className="h-6 w-6 text-muted" aria-hidden />
              <div>
                <div className="text-xs text-muted">{label}</div>
                <div className="text-2xl font-bold tabular">{value ?? "—"}</div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card className="mt-4">
        <CardContent>
          <p className="font-semibold">Fondasi aplikasi sudah berjalan</p>
          <p className="mt-1 text-sm text-muted">
            Angka di atas dibaca langsung dari database Anda lewat akun yang sedang login, sehingga memastikan koneksi dan hak akses (RLS)
            bekerja. Dashboard lengkap (KPI, Kurva S, peringkat) dikerjakan di Tonggak 4.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
