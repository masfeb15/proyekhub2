import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { canAccess } from "@/lib/nav";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { addMaster, updateMaster, type MasterTable } from "./actions";

export const metadata: Metadata = { title: "Master data" };
export const dynamic = "force-dynamic";

const TABS: { key: string; label: string; table: MasterTable; singular: string }[] = [
  { key: "wilayah", label: "Wilayah", table: "regions", singular: "wilayah" },
  { key: "area", label: "Area", table: "areas", singular: "area" },
  { key: "jenis", label: "Jenis proyek", table: "project_types", singular: "jenis proyek" },
  { key: "pm", label: "Project Manager", table: "project_managers", singular: "Project Manager" },
];

interface Row { id: number; nama: string; is_active: boolean; region_id?: number; regions?: { nama: string } | null }

export default async function MasterPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { profile } = await requireProfile();
  if (!canAccess(profile.role, "/pengaturan/master")) redirect("/");
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === sp.tab) ?? TABS[0];
  const supabase = await createClient();
  const select = tab.table === "areas" ? "id, nama, is_active, region_id, regions(nama)" : "id, nama, is_active";
  const [{ data }, regions] = await Promise.all([
    supabase.from(tab.table).select(select).order("nama").limit(1000),
    tab.table === "areas" ? supabase.from("regions").select("id, nama").eq("is_active", true).order("nama") : Promise.resolve({ data: [] as { id: number; nama: string }[] }),
  ]);
  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <PageHeader title="Master data" description="Daftar pilihan yang dipakai pada form dan filter proyek. Nonaktifkan, jangan hapus, agar riwayat tetap utuh." />
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {TABS.map((t) => (
          <Link key={t.key} href={`/pengaturan/master?tab=${t.key}`} role="tab" aria-selected={tab.key === t.key}
            className={cn("min-h-11 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold", tab.key === t.key ? "border-brand-600 text-navy-900" : "border-transparent text-muted hover:text-navy-900")}>
            {t.label}
          </Link>
        ))}
      </div>
      {sp.galat ? <p role="alert" className="mb-3 rounded-lg border border-red-600/40 bg-red-50 px-3 py-2 text-sm font-medium text-crit">{sp.galat}</p> : null}

      <Card className="mb-4 p-4">
        <form action={addMaster.bind(null, tab.table)} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          {tab.table === "areas" ? (
            <label className="block space-y-1 sm:w-48"><span className="text-xs font-medium text-muted">Wilayah</span>
              <Select name="region_id" required defaultValue=""><option value="" disabled>Pilih wilayah</option>{(regions.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.nama}</option>)}</Select>
            </label>
          ) : null}
          <label className="block flex-1 space-y-1"><span className="text-xs font-medium text-muted">Tambah {tab.singular}</span>
            <Input name="nama" required maxLength={120} placeholder={`Nama ${tab.singular}`} />
          </label>
          <Button type="submit">Tambah</Button>
        </form>
      </Card>

      <Card className="divide-y divide-line">
        {rows.length === 0 ? <p className="p-4 text-sm text-muted">Belum ada data.</p> : rows.map((r) => (
          <form key={r.id} action={updateMaster.bind(null, tab.table, r.id)} className="flex flex-wrap items-center gap-2 px-3 py-2">
            {tab.table === "areas" ? <span className="w-24 text-xs font-semibold text-muted">{r.regions?.nama ?? "—"}</span> : null}
            <Input name="nama" defaultValue={r.nama} className="h-10 min-w-0 flex-1" aria-label={`Nama ${tab.singular}`} />
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="is_active" defaultChecked={r.is_active} className="h-4 w-4" />Aktif</label>
            <Button type="submit" size="sm" variant="outline">Simpan</Button>
          </form>
        ))}
      </Card>
    </>
  );
}
