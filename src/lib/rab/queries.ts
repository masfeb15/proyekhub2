import { createClient } from "@/lib/supabase/server";

export interface VersionRow {
  version_id: number; project_id: number; version_no: number; jenis: "awal" | "tambah" | "kurang";
  status: "draft" | "aktif" | "arsip"; tgl_berlaku: string; total_nilai: number; jumlah_item: number; ppn_rate: number;
  nilai_ppn: number; total_dengan_ppn: number; nilai_kontrak: number; selisih_vs_kontrak: number;
  total_dokumen: number | null; selisih_vs_dokumen: number | null; sumber_berkas: string | null; alasan: string | null; diimpor_pada: string | null;
}
export interface SectionRow { id: number; nomor: string; nama: string; urutan: number; kategori: string }
export interface ItemRow {
  id: number; section_id: number; kode: string; uraian: string; kategori: string; satuan: string | null;
  volume: number; harga_satuan: number; nilai: number; urutan: number; bobot: number;
}
export interface RabOverview {
  versions: VersionRow[];
  selected: VersionRow | null;
  sections: SectionRow[];
  items: ItemRow[];
  hasActive: boolean;
  hasDraft: boolean;
  baseline: { eligible: boolean; progresLegacy: number | null };
}

export async function getRabOverview(projectId: number, versiParam: number | null): Promise<RabOverview> {
  const supabase = await createClient();
  const [v, proj, rep] = await Promise.all([
    supabase.from("v_boq_version_totals").select("*").eq("project_id", projectId).order("version_no", { ascending: false }),
    supabase.from("projects").select("progres_legacy").eq("id", projectId).maybeSingle(),
    supabase.from("progress_reports").select("id", { count: "exact", head: true }).eq("project_id", projectId),
  ]);
  const versions = (v.data ?? []) as VersionRow[];
  const aktif = versions.find((x) => x.status === "aktif") ?? null;
  const draft = versions.find((x) => x.status === "draft") ?? null;
  const selected = versions.find((x) => x.version_id === versiParam) ?? aktif ?? draft ?? versions[0] ?? null;

  let sections: SectionRow[] = [];
  let items: ItemRow[] = [];
  if (selected) {
    const [s, i, w] = await Promise.all([
      supabase.from("boq_sections").select("id, nomor, nama, urutan, kategori").eq("version_id", selected.version_id).order("urutan").order("id"),
      supabase.from("boq_items").select("id, section_id, kode, uraian, kategori, satuan, volume, harga_satuan, nilai, urutan").eq("version_id", selected.version_id).order("urutan").order("id").limit(1000),
      supabase.from("v_boq_item_weights").select("item_id, bobot").eq("version_id", selected.version_id).limit(1000),
    ]);
    sections = (s.data ?? []) as SectionRow[];
    const bobot = new Map<number, number>((w.data ?? []).map((x: { item_id: number; bobot: number }) => [x.item_id, Number(x.bobot)]));
    items = ((i.data ?? []) as Omit<ItemRow, "bobot">[]).map((x) => ({
      ...x, volume: Number(x.volume), harga_satuan: Number(x.harga_satuan), nilai: Number(x.nilai), bobot: bobot.get(x.id) ?? 0,
    }));
  }
  const legacy = proj.data?.progres_legacy === null || proj.data?.progres_legacy === undefined ? null : Number(proj.data.progres_legacy);
  return {
    versions: versions.map((x) => ({ ...x, total_nilai: Number(x.total_nilai), nilai_kontrak: Number(x.nilai_kontrak), selisih_vs_kontrak: Number(x.selisih_vs_kontrak) })),
    selected: selected ? { ...selected, total_nilai: Number(selected.total_nilai), nilai_kontrak: Number(selected.nilai_kontrak), selisih_vs_kontrak: Number(selected.selisih_vs_kontrak), nilai_ppn: Number(selected.nilai_ppn), total_dengan_ppn: Number(selected.total_dengan_ppn) } : null,
    sections, items,
    hasActive: !!aktif, hasDraft: !!draft,
    baseline: { eligible: !!aktif && (legacy ?? 0) > 0 && (rep.count ?? 0) === 0, progresLegacy: legacy },
  };
}
