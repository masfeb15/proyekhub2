import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Search } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canAccess } from "@/lib/nav";
import { listCatatProjects, type LaporanStatus } from "@/lib/catat/queries";
import { persen, poin } from "@/lib/format";
import { weekLabel, currentWeek } from "@/lib/catat/week";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DraftBadges } from "@/components/catat/draft-badges";

export const metadata: Metadata = { title: "Catat" };
export const dynamic = "force-dynamic";

const STATUS: Record<LaporanStatus, { label: string; cls: string }> = {
  belum_lapor: { label: "Belum dilaporkan", cls: "border-amber-600/40 bg-amber-50 text-warn" },
  sudah_lapor: { label: "Sudah dilaporkan", cls: "border-green-600/40 bg-green-50 text-ok" },
  tanpa_rab: { label: "RAB belum ada", cls: "border-line bg-slate-100 text-slate-600" },
};

export default async function CatatPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { profile } = await requireProfile();
  if (!canAccess(profile.role, "/catat")) redirect("/");
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const filter = sp.f === "belum" || sp.f === "tanpa_rab" ? sp.f : "semua";
  const { rows, total } = await listCatatProjects(q, filter);
  const chip = (f: string, label: string) => (
    <Link href={`/catat?${new URLSearchParams({ ...(q ? { q } : {}), ...(f !== "semua" ? { f } : {}) }).toString()}`} className={cn("inline-flex min-h-10 items-center rounded-full border px-3 text-sm font-semibold", filter === f ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white text-navy-900")}>{label}</Link>
  );
  return (
    <>
      <PageHeader title="Catat" description={`Minggu berjalan: ${weekLabel(currentWeek())}. Pilih proyek untuk mencatat progres, catatan, kendala, atau foto.`} />
      <div className="mb-3"><DraftBadges /></div>
      <form method="get" className="mb-3 flex gap-2">
        {filter !== "semua" ? <input type="hidden" name="f" value={filter} /> : null}
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input name="q" defaultValue={q} placeholder="Cari kode atau nama proyek" className="pl-9" aria-label="Cari proyek" />
        </div>
        <Button type="submit">Cari</Button>
      </form>
      <div className="mb-3 flex flex-wrap gap-2">{chip("semua", "Semua")}{chip("belum", "Belum dilaporkan")}{chip("tanpa_rab", "RAB belum ada")}</div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-line bg-white p-4 text-sm text-muted">Tidak ada proyek aktif yang cocok.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((p) => (
            <li key={p.id}>
              <Link href={`/catat/${p.id}`} className="flex items-center gap-3 rounded-xl border border-line bg-white p-3 active:bg-canvas">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-muted tabular">{p.kode}</div>
                  <div className="truncate font-semibold">{p.nama}</div>
                  <div className="truncate text-xs text-muted">{[p.nama_pekerjaan, p.wilayah, p.area, p.pic_teknik].filter(Boolean).join(" · ")}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className={cn("rounded-md border px-1.5 py-0.5 font-semibold", STATUS[p.status].cls)}>{STATUS[p.status].label}</span>
                    {p.aktual !== null ? <span className="tabular text-muted">{persen(p.aktual)}{p.deviasi !== null ? ` (${poin(p.deviasi)})` : ""}</span> : p.progres_legacy !== null ? <span className="tabular text-muted">lama {persen(p.progres_legacy, 0)}</span> : null}
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {total > rows.length ? <p className="mt-3 text-center text-xs text-muted">Menampilkan {rows.length} dari {total}. Persempit dengan pencarian.</p> : null}
    </>
  );
}
