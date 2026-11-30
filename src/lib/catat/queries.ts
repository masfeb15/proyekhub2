import { createClient } from "@/lib/supabase/server";
import { addDays, currentWeek, isMonday, weekOptions } from "./week";
import type { RabItemLite } from "./progress";

export type LaporanStatus = "tanpa_rab" | "belum_lapor" | "sudah_lapor";
export interface CatatProject {
  id: number; kode: string; nama: string; nama_pekerjaan: string | null; wilayah: string | null; area: string | null;
  pic_teknik: string | null; progres_legacy: number | null; aktual: number | null; target: number | null; deviasi: number | null;
  status: LaporanStatus;
}

/** Proyek aktif untuk halaman Catat, dengan status laporan minggu ini. "Belum lapor" ditampilkan lebih dulu. */
export async function listCatatProjects(q: string, filter: "semua" | "belum" | "tanpa_rab"): Promise<{ rows: CatatProject[]; total: number }> {
  const supabase = await createClient();
  const week = currentWeek();
  const term = q.replace(/[,()*%\\"']/g, " ").replace(/\s+/g, " ").trim();
  let query = supabase
    .from("v_projects_list")
    .select("id, kode, nama, nama_pekerjaan, wilayah, area, pic_teknik, progres_legacy, aktual, target, deviasi")
    .in("lifecycle_status", ["planning", "in_progress"])
    .order("kode", { ascending: true })
    .limit(1000);
  if (term) query = query.or(`kode.ilike.*${term}*,nama.ilike.*${term}*,kode_spi.ilike.*${term}*`);
  const [p, aktif, rep] = await Promise.all([
    query,
    supabase.from("boq_versions").select("project_id").eq("status", "aktif").limit(5000),
    supabase.from("progress_reports").select("project_id").eq("tanggal_minggu", week).limit(5000),
  ]);
  const hasRab = new Set((aktif.data ?? []).map((x: { project_id: number }) => x.project_id));
  const reported = new Set((rep.data ?? []).map((x: { project_id: number }) => x.project_id));
  const rows: CatatProject[] = ((p.data ?? []) as Omit<CatatProject, "status">[]).map((r) => ({
    ...r,
    progres_legacy: r.progres_legacy === null ? null : Number(r.progres_legacy),
    aktual: r.aktual === null ? null : Number(r.aktual),
    target: r.target === null ? null : Number(r.target),
    deviasi: r.deviasi === null ? null : Number(r.deviasi),
    status: !hasRab.has(r.id) ? "tanpa_rab" : reported.has(r.id) ? "sudah_lapor" : "belum_lapor",
  }));
  const order: Record<LaporanStatus, number> = { belum_lapor: 0, sudah_lapor: 1, tanpa_rab: 2 };
  const filtered = rows.filter((r) => (filter === "belum" ? r.status === "belum_lapor" : filter === "tanpa_rab" ? r.status === "tanpa_rab" : true));
  filtered.sort((a, b) => order[a.status] - order[b.status] || a.kode.localeCompare(b.kode));
  return { rows: filtered.slice(0, 40), total: filtered.length };
}

export interface ProgressFormData {
  project: { id: number; kode: string; nama: string; lifecycle_status: string };
  week: string;
  weeks: string[];
  versionId: number | null;
  sections: { id: number; nomor: string; nama: string }[];
  items: (RabItemLite & { satuan: string | null; prev: number })[];
  existing: { id: number; updatedAt: string; catatan: string | null } | null;
  target: number | null;
  prevTotal: number | null;
}

/** Normalisasi parameter minggu: harus Senin, tidak di masa depan, maksimal 8 minggu ke belakang. */
export function resolveWeek(param: string | undefined, now: Date = new Date()): string {
  const cur = currentWeek(now);
  if (!param || !/^\d{4}-\d{2}-\d{2}$/.test(param)) return cur;
  try {
    if (!isMonday(param)) return cur;
  } catch { return cur; }
  if (param > cur || param < addDays(cur, -56)) return cur;
  return param;
}

export async function getProgressFormData(projectId: number, weekParam: string | undefined): Promise<ProgressFormData | null> {
  const supabase = await createClient();
  const week = resolveWeek(weekParam);
  const { data: project } = await supabase.from("projects").select("id, kode, nama, lifecycle_status").eq("id", projectId).maybeSingle();
  if (!project) return null;

  const { data: ver } = await supabase.from("boq_versions").select("id").eq("project_id", projectId).eq("status", "aktif").maybeSingle();
  const base: ProgressFormData = { project, week, weeks: weekOptions(new Date(), 4), versionId: ver?.id ?? null, sections: [], items: [], existing: null, target: null, prevTotal: null };
  if (!ver) return base;

  const [secs, its, wts, existing, prevRep, tgt] = await Promise.all([
    supabase.from("boq_sections").select("id, nomor, nama").eq("version_id", ver.id).order("urutan").order("id"),
    supabase.from("boq_items").select("id, item_key, kode, uraian, satuan, section_id, urutan").eq("version_id", ver.id).order("urutan").order("id").limit(2000),
    supabase.from("v_boq_item_weights").select("item_id, bobot").eq("version_id", ver.id).limit(2000),
    supabase.from("progress_reports").select("id, updated_at, catatan").eq("project_id", projectId).eq("tanggal_minggu", week).maybeSingle(),
    supabase.from("progress_reports").select("id").eq("project_id", projectId).lt("tanggal_minggu", week).order("tanggal_minggu", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("progress_targets").select("target_kumulatif").eq("project_id", projectId).eq("tanggal_minggu", week).maybeSingle(),
  ]);

  const [curItems, prevItems, prevAgg] = await Promise.all([
    existing.data ? supabase.from("progress_items").select("item_key, percent_complete").eq("report_id", existing.data.id).limit(2000) : Promise.resolve({ data: [] as { item_key: string; percent_complete: number }[] }),
    prevRep.data ? supabase.from("progress_items").select("item_key, percent_complete").eq("report_id", prevRep.data.id).limit(2000) : Promise.resolve({ data: [] as { item_key: string; percent_complete: number }[] }),
    prevRep.data ? supabase.from("v_project_progress").select("aktual_kumulatif").eq("report_id", prevRep.data.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const bobot = new Map<number, number>((wts.data ?? []).map((x: { item_id: number; bobot: number }) => [x.item_id, Number(x.bobot)]));
  const cur = new Map<string, number>((curItems.data ?? []).map((x) => [x.item_key, Number(x.percent_complete)]));
  const prev = new Map<string, number>((prevItems.data ?? []).map((x) => [x.item_key, Number(x.percent_complete)]));

  return {
    ...base,
    sections: (secs.data ?? []) as ProgressFormData["sections"],
    items: ((its.data ?? []) as { id: number; item_key: string; kode: string; uraian: string; satuan: string | null; section_id: number }[]).map((i) => ({
      item_key: i.item_key, kode: i.kode, uraian: i.uraian, satuan: i.satuan, section_id: i.section_id,
      bobot: bobot.get(i.id) ?? 0,
      prev: prev.get(i.item_key) ?? 0,
      dasar: existing.data ? cur.get(i.item_key) ?? prev.get(i.item_key) ?? 0 : prev.get(i.item_key) ?? 0,
    })),
    existing: existing.data ? { id: existing.data.id, updatedAt: existing.data.updated_at, catatan: existing.data.catatan } : null,
    target: tgt.data ? Number(tgt.data.target_kumulatif) : null,
    prevTotal: prevAgg.data ? Number((prevAgg.data as { aktual_kumulatif: number }).aktual_kumulatif) : null,
  };
}

export async function getCatatHub(projectId: number) {
  const supabase = await createClient();
  const week = currentWeek();
  const [p, rep, issues, notes, photos, ver] = await Promise.all([
    supabase.from("v_projects_list").select("id, kode, nama, nama_pekerjaan, wilayah, area, pic_teknik, progres_legacy, aktual, target, deviasi, lifecycle_status").eq("id", projectId).maybeSingle(),
    supabase.from("progress_reports").select("id, updated_at").eq("project_id", projectId).eq("tanggal_minggu", week).maybeSingle(),
    supabase.from("v_open_issues").select("note_id, judul, prioritas, status, tanggal, umur_hari").eq("project_id", projectId).order("tanggal", { ascending: false }).limit(10),
    supabase.from("field_notes").select("id, tanggal, judul, isi, jenis").eq("project_id", projectId).eq("jenis", "catatan").order("created_at", { ascending: false }).limit(5),
    supabase.from("attachments").select("id, storage_path, created_at").eq("project_id", projectId).order("created_at", { ascending: false }).limit(8),
    supabase.from("boq_versions").select("id").eq("project_id", projectId).eq("status", "aktif").maybeSingle(),
  ]);
  if (!p.data) return null;
  return { project: p.data, week, reported: !!rep.data, hasRab: !!ver.data, issues: issues.data ?? [], notes: notes.data ?? [], photos: photos.data ?? [] };
}
