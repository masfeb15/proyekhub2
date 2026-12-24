import { currentWeek, mondayOf, todayIso, isMonday } from "@/lib/catat/week";
import { isIsoDate } from "@/lib/schedule/form";
import type { DashStatus } from "@/lib/dashboard/params";

export interface ReportParams {
  wilayah: number | null;
  area: number | null;
  pm: number | null;
  jenis: number | null;
  tahun: number | null;
  status: DashStatus;
  tanggal: string;   // yyyy-mm-dd (harian)
  minggu: string;    // Senin (mingguan)
  bulan: string;     // yyyy-mm (bulanan)
}

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const id = (v: string | string[] | undefined) => { const n = Number(one(v)); return Number.isInteger(n) && n > 0 ? n : null; };
const STATUS: DashStatus[] = ["aktif", "semua", "planning", "in_progress", "completed", "retensi", "cancelled"];

export function parseReportParams(raw: Raw, now: Date = new Date()): ReportParams {
  const today = todayIso(now);
  const t = one(raw.tanggal) ?? "";
  const m = one(raw.minggu) ?? "";
  const b = one(raw.bulan) ?? "";
  const st = one(raw.status) as DashStatus;
  return {
    wilayah: id(raw.wilayah), area: id(raw.area), pm: id(raw.pm), jenis: id(raw.jenis), tahun: id(raw.tahun),
    status: STATUS.includes(st) ? st : "aktif",
    tanggal: isIsoDate(t) && t <= today ? t : today,
    minggu: isIsoDate(m) ? mondayOf(m) : currentWeek(now),
    bulan: /^\d{4}-(0[1-9]|1[0-2])$/.test(b) ? b : today.slice(0, 7),
  };
}

/** Akhir bulan (yyyy-mm-dd) untuk "yyyy-mm". */
export function monthEnd(bulan: string): string {
  const [y, m] = bulan.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
export const monthStart = (bulan: string) => `${bulan}-01`;

/** Argumen RPC fn_report_projects / fn_report_groups. */
export function filterArgs(p: ReportParams) {
  return { p_region: p.wilayah, p_area: p.area, p_pm: p.pm, p_type: p.jenis, p_tahun: p.tahun, p_status: p.status };
}

/** Parameter sebagai string kueri (tanpa nilai bawaan agar tautan pendek). */
export function toQuery(p: ReportParams, extra: Record<string, string> = {}): string {
  const u = new URLSearchParams();
  if (p.wilayah) u.set("wilayah", String(p.wilayah));
  if (p.area) u.set("area", String(p.area));
  if (p.pm) u.set("pm", String(p.pm));
  if (p.jenis) u.set("jenis", String(p.jenis));
  if (p.tahun) u.set("tahun", String(p.tahun));
  if (p.status !== "aktif") u.set("status", p.status);
  u.set("tanggal", p.tanggal); u.set("minggu", p.minggu); u.set("bulan", p.bulan);
  for (const [k, v] of Object.entries(extra)) u.set(k, v);
  return u.toString();
}

export { isMonday };
