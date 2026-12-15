import { createClient } from "@/lib/supabase/server";
import { PAGE_SIZE, sanitizeSearch, type ListParams } from "./params";

export interface ProjectListRow {
  id: number;
  kode: string;
  kode_sementara: boolean;
  nama: string;
  nama_pekerjaan: string | null;
  kode_spi: string | null;
  tahun_kontrak: number | null;
  lifecycle_status: "planning" | "in_progress" | "completed" | "cancelled";
  retensi_status: "berjalan" | "selesai" | null;
  kategori_usaha: string | null;
  region_id: number | null;
  wilayah: string | null;
  area_id: number | null;
  area: string | null;
  type_id: number | null;
  jenis: string | null;
  pm_id: number | null;
  pic_teknik: string | null;
  tgl_mulai: string | null;
  target_selesai: string | null;
  tgl_bast: string | null;
  nilai_kontrak: number;
  progres_legacy: number | null;
  aktual: number | null;
  target: number | null;
  deviasi: number | null;
  minggu_laporan: string | null;
  health_status: "on_track" | "warning" | "critical" | null;
  alert_aktif: number;
  perlu_dilengkapi: boolean;
}

export interface MasterOption {
  id: number;
  nama: string;
  region_id?: number;
}
export interface FilterOptions {
  regions: MasterOption[];
  areas: (MasterOption & { wilayah: string | null })[];
  types: MasterOption[];
  pms: MasterOption[];
}

export async function getFilterOptions(): Promise<FilterOptions> {
  const supabase = await createClient();
  const [r, a, t, m] = await Promise.all([
    supabase.from("regions").select("id, nama").eq("is_active", true).order("nama"),
    supabase.from("areas").select("id, nama, region_id, regions(nama)").eq("is_active", true).order("nama"),
    supabase.from("project_types").select("id, nama").eq("is_active", true).order("nama"),
    supabase.from("project_managers").select("id, nama").eq("is_active", true).order("nama"),
  ]);
  return {
    regions: (r.data ?? []) as MasterOption[],
    areas: ((a.data ?? []) as unknown as { id: number; nama: string; region_id: number; regions: { nama: string } | null }[]).map((x) => ({
      id: x.id, nama: x.nama, region_id: x.region_id, wilayah: x.regions?.nama ?? null,
    })),
    types: (t.data ?? []) as MasterOption[],
    pms: (m.data ?? []) as MasterOption[],
  };
}

export async function listProjects(f: ListParams): Promise<{ rows: ProjectListRow[]; count: number; error: string | null }> {
  const supabase = await createClient();
  let q = supabase.from("v_projects_list").select("*", { count: "exact" });

  switch (f.status) {
    case "aktif": q = q.in("lifecycle_status", ["planning", "in_progress"]); break;
    case "semua": break;
    case "retensi": q = q.not("retensi_status", "is", null); break;
    default: q = q.eq("lifecycle_status", f.status);
  }
  const term = sanitizeSearch(f.q);
  if (term) q = q.or(`kode.ilike.*${term}*,nama.ilike.*${term}*,kode_spi.ilike.*${term}*,nama_pekerjaan.ilike.*${term}*`);
  if (f.wilayah) q = q.eq("region_id", f.wilayah);
  if (f.area) q = q.eq("area_id", f.area);
  if (f.jenis) q = q.eq("type_id", f.jenis);
  if (f.pm) q = q.eq("pm_id", f.pm);
  if (f.tahun) q = q.eq("tahun_kontrak", f.tahun);
  if (f.health) q = q.eq("health_status", f.health);
  if (f.lengkapi) q = q.eq("perlu_dilengkapi", true);
  if (f.lapor === "ada") q = q.not("aktual", "is", null);
  if (f.lapor === "belum") q = q.is("aktual", null);

  switch (f.sort) {
    case "kode_asc": q = q.order("kode", { ascending: true }); break;
    case "nama_asc": q = q.order("nama", { ascending: true }); break;
    case "kontrak_desc": q = q.order("nilai_kontrak", { ascending: false }); break;
    case "deviasi_asc": q = q.order("deviasi", { ascending: true, nullsFirst: false }); break;
    default: q = q.order("tahun_kontrak", { ascending: false, nullsFirst: false });
  }
  q = q.order("id", { ascending: false });

  const from = (f.page - 1) * PAGE_SIZE;
  const { data, count, error } = await q.range(from, from + PAGE_SIZE - 1);
  return { rows: (data ?? []) as ProjectListRow[], count: count ?? 0, error: error?.message ?? null };
}

export interface ProjectDetail {
  view: ProjectListRow;
  raw: Record<string, unknown>;
  alerts: { id: number; level: "warning" | "critical"; pesan: string; dibuat_pada: string; alert_rules: { nama: string } | null }[];
  issues: { note_id: number; judul: string; prioritas: string; status: string; tanggal: string; umur_hari: number }[];
}

export async function getProjectDetail(id: number): Promise<ProjectDetail | null> {
  const supabase = await createClient();
  const [v, p, a, i] = await Promise.all([
    supabase.from("v_projects_list").select("*").eq("id", id).maybeSingle(),
    supabase.from("projects").select("*").eq("id", id).maybeSingle(),
    supabase.from("alerts").select("id, level, pesan, dibuat_pada, alert_rules(nama)").eq("project_id", id).is("diselesaikan_pada", null).order("dibuat_pada", { ascending: false }),
    supabase.from("v_open_issues").select("note_id, judul, prioritas, status, tanggal, umur_hari").eq("project_id", id).order("tanggal", { ascending: false }),
  ]);
  if (!v.data || !p.data) return null;
  return {
    view: v.data as ProjectListRow,
    raw: p.data as Record<string, unknown>,
    alerts: (a.data ?? []) as unknown as ProjectDetail["alerts"],
    issues: (i.data ?? []) as ProjectDetail["issues"],
  };
}

export async function getLegacyLogs(projectId: number, page: number, pageSize = 50) {
  const supabase = await createClient();
  const from = (page - 1) * pageSize;
  const { data, count } = await supabase
    .from("legacy_progress_logs")
    .select("id, tanggal, pct_sebelum, pct_baru, tagihan, retensi, no_invoice, keterangan", { count: "exact" })
    .eq("project_id", projectId)
    .order("tanggal", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .range(from, from + pageSize - 1);
  return { rows: (data ?? []) as { id: number; tanggal: string | null; pct_sebelum: number | null; pct_baru: number | null; tagihan: number | null; retensi: number | null; no_invoice: string | null; keterangan: string | null }[], count: count ?? 0 };
}

export interface RecentReport { tanggal_minggu: string; aktual_kumulatif: number; reported_progress: number; target_kumulatif: number | null; deviasi: number | null }
export async function getRecentReports(projectId: number): Promise<RecentReport[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("v_project_deviation").select("tanggal_minggu, aktual_kumulatif, reported_progress, target_kumulatif, deviasi").eq("project_id", projectId).order("tanggal_minggu", { ascending: false }).limit(8);
  return ((data ?? []) as Record<string, number | string | null>[]).map((r) => ({
    tanggal_minggu: String(r.tanggal_minggu), aktual_kumulatif: Number(r.aktual_kumulatif), reported_progress: Number(r.reported_progress),
    target_kumulatif: r.target_kumulatif === null ? null : Number(r.target_kumulatif), deviasi: r.deviasi === null ? null : Number(r.deviasi),
  }));
}
