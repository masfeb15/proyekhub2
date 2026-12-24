import type { SupabaseClient } from "@supabase/supabase-js";
import { stampWib } from "./format";
import { filterArgs, type ReportParams } from "./params";
import type { Kpi, ReportData } from "./types";
import type { ReportDef } from "./catalog";

/** Satu baris proyek dari fn_report_projects. */
export interface RP {
  id: number; kode: string; nama: string; nama_pekerjaan: string | null; wilayah: string | null; area: string | null; jenis: string | null;
  pic_teknik: string | null; lifecycle_status: string; health_status: "on_track" | "warning" | "critical" | null;
  tahun_kontrak: number | null; customer: string | null; pic_sales: string | null; korwil_teknik: string | null;
  nilai_kontrak: number; ppn_rate: number | null; rab_total: number | null; rab_total_ppn: number | null;
  tgl_mulai: string | null; target_selesai: string | null; tgl_bast: string | null;
  aktual: number | null; tgl_laporan: string | null; target_kini: number | null; deviasi_kini: number | null;
  target_laporan: number | null; deviasi_laporan: number | null; progres_legacy: number | null;
  nilai_hpp: number | null; tertagih: number | null; nilai_retensi: number | null; retensi_status: string | null; term_payment: string | null;
}
export interface RG { grup: string; n: number; nilai: number; aktual: number | null; target: number | null; deviasi: number | null; critical: number; warning: number; belum_lapor: number; berlaporan: number; nilai_terealisasi: number }

export interface Names { wilayah: (id: number | null) => string; area: (id: number | null) => string; pm: (id: number | null) => string; jenis: (id: number | null) => string }
export interface Ctx { supabase: SupabaseClient; p: ReportParams; names: Names; oleh: string; now: Date }

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export async function loadProjects(ctx: Ctx, limit = 5000): Promise<RP[]> {
  const { data, error } = await ctx.supabase.rpc("fn_report_projects", { ...filterArgs(ctx.p), p_limit: limit });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => {
    const o = { ...r } as Record<string, unknown>;
    for (const k of ["nilai_kontrak", "ppn_rate", "rab_total", "rab_total_ppn", "aktual", "target_kini", "deviasi_kini", "target_laporan", "deviasi_laporan", "progres_legacy", "nilai_hpp", "tertagih", "nilai_retensi"]) o[k] = num(o[k]);
    o.nilai_kontrak = Number(o.nilai_kontrak ?? 0);
    return o as unknown as RP;
  });
}

export async function loadGroups(ctx: Ctx, by: "wilayah" | "area" | "jenis" | "pm"): Promise<RG[]> {
  const { data, error } = await ctx.supabase.rpc("fn_report_groups", { p_by: by, ...filterArgs(ctx.p) });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    grup: String(r.grup), n: Number(r.n), nilai: Number(r.nilai ?? 0), aktual: num(r.aktual), target: num(r.target), deviasi: num(r.deviasi),
    critical: Number(r.critical), warning: Number(r.warning), belum_lapor: Number(r.belum_lapor), berlaporan: Number(r.berlaporan), nilai_terealisasi: Number(r.nilai_terealisasi ?? 0),
  }));
}

/** Menjalankan kueri per kelompok id agar URL PostgREST tidak terlalu panjang. */
export async function chunked<T>(ids: number[], run: (chunk: number[]) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>, size = 80): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += size) {
    const { data, error } = await run(ids.slice(i, i + size));
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

/** Rata-rata berbobot (bobot negatif/nol diabaikan); null bila tidak ada data. Sama dengan aturan fn_dashboard. */
export function weighted<T>(rows: T[], value: (r: T) => number | null, weight: (r: T) => number): number | null {
  let s = 0, w = 0;
  for (const r of rows) { const v = value(r), x = weight(r); if (v === null || !(x > 0)) continue; s += v * x; w += x; }
  return w > 0 ? s / w : null;
}

export const HEALTH: Record<string, string> = { critical: "Critical", warning: "Warning", on_track: "On Track" };
export const LIFE: Record<string, string> = { planning: "Planning", in_progress: "In Progress", completed: "Completed", cancelled: "Cancelled" };
export const STATUS_LABEL: Record<string, string> = { aktif: "Aktif (Planning + In Progress)", semua: "Semua", planning: "Planning", in_progress: "In Progress", completed: "Completed", retensi: "Dalam masa retensi", cancelled: "Cancelled" };
export const healthOf = (r: Pick<RP, "health_status" | "aktual">): string => (r.health_status === "on_track" && r.aktual === null ? "Belum dilaporkan" : r.health_status ? HEALTH[r.health_status] : "—");

export function kop(def: ReportDef, ctx: Ctx, extraParams: [string, string][] = [], subjudul?: string): Omit<ReportData, "sections"> {
  const { p, names } = ctx;
  const parameter: [string, string][] = [
    ...extraParams,
    ["Wilayah", names.wilayah(p.wilayah)], ["PM", names.pm(p.pm)],
    ...(p.area ? ([["Area", names.area(p.area)]] as [string, string][]) : []),
    ...(p.jenis ? ([["Jenis proyek", names.jenis(p.jenis)]] as [string, string][]) : []),
    ...(p.tahun ? ([["Tahun kontrak", String(p.tahun)]] as [string, string][]) : []),
    ["Status", STATUS_LABEL[p.status]],
  ];
  return { kode: def.slug, judul: def.nama, subjudul, parameter, dibuat: stampWib(ctx.now), oleh: ctx.oleh };
}

export const kpi = (label: string, value: string, tone?: Kpi["tone"]): Kpi => ({ label, value, tone });
export const countBy = <T,>(rows: T[], f: (r: T) => boolean) => rows.reduce((n, r) => n + (f(r) ? 1 : 0), 0);

async function rpcJson<T>(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export interface ProgAt { project_id: number; tanggal_minggu: string; aktual: number | null; target: number | null; deviasi: number | null; catatan: string | null }
/** Laporan progres terakhir tiap proyek pada atau sebelum `date`. */
export async function progressAt(ctx: Ctx, ids: number[], date: string): Promise<Map<number, ProgAt>> {
  if (ids.length === 0) return new Map();
  const rows = await rpcJson<Record<string, unknown>[]>(ctx, "fn_report_progress_at", { p_ids: ids, p_date: date });
  return new Map(rows.map((r) => [Number(r.project_id), { project_id: Number(r.project_id), tanggal_minggu: String(r.tanggal_minggu), aktual: num(r.aktual), target: num(r.target), deviasi: num(r.deviasi), catatan: (r.catatan as string | null) ?? null }]));
}
export interface MonthCount { project_id: number; laporan: number; milestone: number; kendala: number; aktivitas_selesai: number }
export async function monthCounts(ctx: Ctx, ids: number[], start: string, end: string): Promise<Map<number, MonthCount>> {
  if (ids.length === 0) return new Map();
  const rows = await rpcJson<MonthCount[]>(ctx, "fn_report_month", { p_ids: ids, p_start: start, p_end: end });
  return new Map(rows.map((r) => [Number(r.project_id), { project_id: Number(r.project_id), laporan: Number(r.laporan), milestone: Number(r.milestone), kendala: Number(r.kendala), aktivitas_selesai: Number(r.aktivitas_selesai) }]));
}
export interface DayData {
  notes: { project_id: number; jenis: string; judul: string; isi: string | null; prioritas: string | null; status: string | null }[];
  activities: { project_id: number; nama: string; rencana_mulai: string; rencana_selesai: string; persen: number; persen_rencana: number; status: string }[];
  foto: { project_id: number; n: number }[];
}
export async function dayData(ctx: Ctx, ids: number[], date: string): Promise<DayData> {
  if (ids.length === 0) return { notes: [], activities: [], foto: [] };
  return rpcJson<DayData>(ctx, "fn_report_day", { p_ids: ids, p_date: date });
}
export interface DelayData {
  activities: { project_id: number; nama: string; rencana_mulai: string; rencana_selesai: string; persen: number; persen_rencana: number; status: string }[];
  milestones: { project_id: number; nama: string; tanggal: string }[];
}
export async function delayData(ctx: Ctx, ids: number[]): Promise<DelayData> {
  if (ids.length === 0) return { activities: [], milestones: [] };
  return rpcJson<DelayData>(ctx, "fn_report_delay", { p_ids: ids });
}
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
