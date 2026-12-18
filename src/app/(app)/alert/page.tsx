import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canWrite } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { getFilterOptions } from "@/lib/projects/queries";
import { tanggal } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { HealthBadge } from "@/components/ui/badge";
import { AckButton } from "@/components/alerts/ack-button";

export const metadata: Metadata = { title: "Alert" };
export const dynamic = "force-dynamic";
const PAGE = 30;

interface Row {
  id: number; level: "warning" | "critical"; pesan: string; dibuat_pada: string; diselesaikan_pada: string | null; diakui_pada: string | null;
  projects: { id: number; kode: string; nama: string; region_id: number | null; regions: { nama: string } | null };
  alert_rules: { nama: string } | null;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AlertPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { profile } = await requireProfile();
  const sp = await searchParams;
  const tab = one(sp.tab) === "riwayat" ? "riwayat" : "aktif";
  const level = one(sp.level) === "critical" || one(sp.level) === "warning" ? (one(sp.level) as "critical" | "warning") : null;
  const wilayah = Number(one(sp.wilayah)) > 0 ? Number(one(sp.wilayah)) : null;
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const supabase = await createClient();

  let q = supabase
    .from("alerts")
    .select("id, level, pesan, dibuat_pada, diselesaikan_pada, diakui_pada, projects!inner(id, kode, nama, region_id, regions(nama)), alert_rules(nama)", { count: "exact" });
  q = tab === "aktif" ? q.is("diselesaikan_pada", null) : q.not("diselesaikan_pada", "is", null).gte("diselesaikan_pada", new Date(Date.now() - 30 * 86400_000).toISOString());
  if (level) q = q.eq("level", level);
  if (wilayah) q = q.eq("projects.region_id", wilayah);
  q = tab === "aktif" ? q.order("level", { ascending: false }).order("dibuat_pada", { ascending: false }) : q.order("diselesaikan_pada", { ascending: false });
  const [{ data, count, error }, opts, cnt] = await Promise.all([
    q.range((page - 1) * PAGE, page * PAGE - 1),
    getFilterOptions(),
    supabase.from("alerts").select("level").is("diselesaikan_pada", null).limit(5000),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const aktifCritical = (cnt.data ?? []).filter((x: { level: string }) => x.level === "critical").length;
  const aktifWarning = (cnt.data ?? []).filter((x: { level: string }) => x.level === "warning").length;
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE));
  const href = (changes: Record<string, string | number | null>) => {
    const u = new URLSearchParams();
    const m = { tab: tab === "aktif" ? null : tab, level, wilayah, page: page > 1 ? page : null, ...changes };
    for (const [k, v] of Object.entries(m)) if (v !== null && v !== undefined && v !== "") u.set(k, String(v));
    const s = u.toString();
    return s ? `/alert?${s}` : "/alert";
  };
  const write = canWrite(profile.role);

  return (
    <>
      <PageHeader title="Alert" description={`${aktifCritical} Critical · ${aktifWarning} Warning aktif. Alert menutup sendiri saat kondisinya pulih; "sudah dilihat" hanya penanda.`} />
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="flex gap-1" role="tablist" aria-label="Jenis daftar">
          {(["aktif", "riwayat"] as const).map((t) => (
            <Link key={t} href={href({ tab: t === "aktif" ? null : t, page: null })} role="tab" aria-selected={tab === t}
              className={cn("min-h-10 rounded-full border px-4 py-2 text-sm font-semibold", tab === t ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white")}>{t === "aktif" ? "Aktif" : "Riwayat 30 hari"}</Link>
          ))}
        </div>
        <form method="get" className="flex flex-wrap items-end gap-2">
          {tab === "riwayat" ? <input type="hidden" name="tab" value="riwayat" /> : null}
          <label className="space-y-1"><span className="block text-xs font-medium text-muted">Level</span>
            <Select name="level" defaultValue={level ?? ""} className="h-10 w-36"><option value="">Semua</option><option value="critical">Critical</option><option value="warning">Warning</option></Select></label>
          <label className="space-y-1"><span className="block text-xs font-medium text-muted">Wilayah</span>
            <Select name="wilayah" defaultValue={wilayah ?? ""} className="h-10 w-40"><option value="">Semua</option>{opts.regions.map((r) => <option key={r.id} value={r.id}>{r.nama}</option>)}</Select></label>
          <Button type="submit" size="sm" variant="navy">Terapkan</Button>
        </form>
      </div>

      {error ? <Card className="p-4 text-sm font-medium text-crit">Alert tidak dapat dimuat: {error.message}</Card> : rows.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted">{tab === "aktif" ? "Tidak ada alert aktif pada filter ini." : "Tidak ada alert yang selesai dalam 30 hari terakhir."}</Card>
      ) : (
        <Card className="divide-y divide-line">
          {rows.map((a) => (
            <div key={a.id} className="flex flex-wrap items-start gap-3 p-3">
              <HealthBadge level={a.level} />
              <div className="min-w-0 flex-1">
                {/* Bila pesan sudah diawali nama aturan (mis. "Melewati target selesai ..."), jangan ulangi judulnya. */}
                {a.pesan.toLowerCase().startsWith((a.alert_rules?.nama ?? "\u0000").toLowerCase()) ? null : <div className="text-sm font-semibold">{a.alert_rules?.nama ?? "Alert"}</div>}
                <div className={cn("text-sm", a.pesan.toLowerCase().startsWith((a.alert_rules?.nama ?? "\u0000").toLowerCase()) && "font-semibold")}>{a.pesan}</div>
                <div className="mt-0.5 text-xs text-muted">
                  <Link className="font-semibold text-navy-900 underline" href={`/proyek/${a.projects.id}`}>{a.projects.kode} · {a.projects.nama}</Link>
                  {a.projects.regions ? ` · ${a.projects.regions.nama}` : ""} · sejak {tanggal(a.dibuat_pada)}
                  {a.diselesaikan_pada ? ` · selesai ${tanggal(a.diselesaikan_pada)}` : a.diakui_pada ? ` · dilihat ${tanggal(a.diakui_pada)}` : ""}
                </div>
              </div>
              {tab === "aktif" && write ? <AckButton alertId={a.id} acked={!!a.diakui_pada} /> : null}
            </div>
          ))}
        </Card>
      )}

      {pages > 1 ? (
        <nav className="mt-4 flex items-center justify-between" aria-label="Halaman">
          <Button asChild variant="outline" size="sm" className={page <= 1 ? "pointer-events-none opacity-40" : ""}><Link href={href({ page: page - 1 > 1 ? page - 1 : null })}><ChevronLeft className="h-4 w-4" aria-hidden />Sebelumnya</Link></Button>
          <span className="text-xs text-muted tabular">halaman {page}/{pages}</span>
          <Button asChild variant="outline" size="sm" className={page >= pages ? "pointer-events-none opacity-40" : ""}><Link href={href({ page: page + 1 })}>Berikutnya<ChevronRight className="h-4 w-4" aria-hidden /></Link></Button>
        </nav>
      ) : null}
    </>
  );
}
