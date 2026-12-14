/** Parameter filter dashboard (dari query string) dan pemetaannya ke argumen fn_dashboard. */

export type DashStatus = "aktif" | "semua" | "planning" | "in_progress" | "completed" | "retensi" | "cancelled";
export type GrupBy = "wilayah" | "area" | "jenis" | "pm";

export interface DashParams {
  wilayah: number | null;
  area: number | null;
  pm: number | null;
  jenis: number | null;
  tahun: number | null;
  status: DashStatus;
  minggu: 12 | 26 | 52;
  grup: GrupBy;
}

const STATUS: DashStatus[] = ["aktif", "semua", "planning", "in_progress", "completed", "retensi", "cancelled"];
const GRUP: GrupBy[] = ["wilayah", "area", "jenis", "pm"];
type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const id = (v: string | string[] | undefined) => {
  const n = Number(one(v));
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function parseDashParams(raw: Raw): DashParams {
  const status = one(raw.status) as DashStatus;
  const grup = one(raw.grup) as GrupBy;
  const minggu = Number(one(raw.minggu));
  return {
    wilayah: id(raw.wilayah), area: id(raw.area), pm: id(raw.pm), jenis: id(raw.jenis), tahun: id(raw.tahun),
    status: STATUS.includes(status) ? status : "aktif",
    minggu: minggu === 12 || minggu === 52 ? minggu : 26,
    grup: GRUP.includes(grup) ? grup : "wilayah",
  };
}

export function toRpcArgs(p: DashParams) {
  return {
    p_region: p.wilayah, p_area: p.area, p_pm: p.pm, p_type: p.jenis, p_tahun: p.tahun, p_status: p.status, p_weeks: p.minggu, p_limit: 10,
  };
}

/** Tautan ke halaman lain dengan filter yang sama (untuk penelusuran dari kartu KPI), mis. /proyek?health=critical. */
export function drillHref(base: string, p: DashParams, extra: Record<string, string> = {}): string {
  const u = new URLSearchParams();
  if (p.wilayah) u.set("wilayah", String(p.wilayah));
  if (p.area) u.set("area", String(p.area));
  if (p.pm) u.set("pm", String(p.pm));
  if (p.jenis) u.set("jenis", String(p.jenis));
  if (p.tahun) u.set("tahun", String(p.tahun));
  if (p.status !== "aktif") u.set("status", p.status);
  for (const [k, v] of Object.entries(extra)) u.set(k, v);
  const s = u.toString();
  return s ? `${base}?${s}` : base;
}

export function dashHref(p: DashParams, changes: Partial<DashParams> = {}): string {
  const q = { ...p, ...changes };
  const u = new URLSearchParams();
  if (q.wilayah) u.set("wilayah", String(q.wilayah));
  if (q.area) u.set("area", String(q.area));
  if (q.pm) u.set("pm", String(q.pm));
  if (q.jenis) u.set("jenis", String(q.jenis));
  if (q.tahun) u.set("tahun", String(q.tahun));
  if (q.status !== "aktif") u.set("status", q.status);
  if (q.minggu !== 26) u.set("minggu", String(q.minggu));
  if (q.grup !== "wilayah") u.set("grup", q.grup);
  const s = u.toString();
  return s ? `/?${s}` : "/";
}
