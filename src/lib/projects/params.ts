export const PAGE_SIZE = 25;

export type StatusFilter = "aktif" | "semua" | "planning" | "in_progress" | "completed" | "cancelled" | "retensi";
export type SortKey = "tahun_desc" | "kode_asc" | "nama_asc" | "kontrak_desc" | "deviasi_asc";

export interface ListParams {
  q: string;
  status: StatusFilter;
  wilayah: number | null;
  area: number | null;
  jenis: number | null;
  pm: number | null;
  tahun: number | null;
  health: "on_track" | "warning" | "critical" | null;
  lengkapi: boolean;
  lapor: "ada" | "belum" | null;
  sort: SortKey;
  page: number;
}

const STATUSES: StatusFilter[] = ["aktif", "semua", "planning", "in_progress", "completed", "cancelled", "retensi"];
const SORTS: SortKey[] = ["tahun_desc", "kode_asc", "nama_asc", "kontrak_desc", "deviasi_asc"];
const HEALTH = ["on_track", "warning", "critical"] as const;

type Raw = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const id = (v: string | string[] | undefined) => {
  const s = one(v);
  const n = s ? Number(s) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function parseListParams(raw: Raw): ListParams {
  const status = one(raw.status) as StatusFilter;
  const sort = one(raw.sort) as SortKey;
  const health = one(raw.health) as ListParams["health"];
  const page = Number(one(raw.page));
  return {
    q: (one(raw.q) ?? "").trim().slice(0, 80),
    status: STATUSES.includes(status) ? status : "aktif",
    wilayah: id(raw.wilayah),
    area: id(raw.area),
    jenis: id(raw.jenis),
    pm: id(raw.pm),
    tahun: id(raw.tahun),
    health: health && (HEALTH as readonly string[]).includes(health) ? health : null,
    lengkapi: one(raw.lengkapi) === "1",
    lapor: one(raw.lapor) === "ada" || one(raw.lapor) === "belum" ? (one(raw.lapor) as "ada" | "belum") : null,
    sort: SORTS.includes(sort) ? sort : "tahun_desc",
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

/** Buang karakter yang berarti khusus dalam filter PostgREST (koma, tanda kurung, wildcard). */
export function sanitizeSearch(q: string): string {
  return q.replace(/[,()*%\\"']/g, " ").replace(/\s+/g, " ").trim();
}

/** Susun query string dari parameter (hanya yang bukan nilai bawaan) dengan perubahan tertentu. */
export function listHref(base: string, f: ListParams, changes: Partial<ListParams> = {}): string {
  const p = { ...f, ...changes };
  const u = new URLSearchParams();
  if (p.q) u.set("q", p.q);
  if (p.status !== "aktif") u.set("status", p.status);
  if (p.wilayah) u.set("wilayah", String(p.wilayah));
  if (p.area) u.set("area", String(p.area));
  if (p.jenis) u.set("jenis", String(p.jenis));
  if (p.pm) u.set("pm", String(p.pm));
  if (p.tahun) u.set("tahun", String(p.tahun));
  if (p.health) u.set("health", p.health);
  if (p.lengkapi) u.set("lengkapi", "1");
  if (p.lapor) u.set("lapor", p.lapor);
  if (p.sort !== "tahun_desc") u.set("sort", p.sort);
  if (p.page > 1) u.set("page", String(p.page));
  const s = u.toString();
  return s ? `${base}?${s}` : base;
}
