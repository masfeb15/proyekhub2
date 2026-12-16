import { MEP, type MepCategory } from "@/lib/import/rab";

/** Aturan formulir aktivitas/milestone; mencerminkan constraint database (0004) dan memberi pesan yang jelas. */

export interface ActivityFields {
  nama: string;
  kategori: MepCategory | null;
  rencana_mulai: string;
  rencana_selesai: string;
  aktual_mulai: string | null;
  aktual_selesai: string | null;
  persen_selesai: number;
}
export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isIsoDate(v: string): boolean {
  if (!DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
const str = (v: FormDataEntryValue | null) => (v === null ? "" : String(v)).trim();
const dateOrNull = (v: string) => (v === "" ? null : v);
const minDate = (a: string, b: string) => (a <= b ? a : b);

/** Menormalkan dan memvalidasi satu aktivitas. `today` dipakai untuk mengisi tanggal aktual yang logis. */
export function normalizeActivity(raw: ActivityFields, today: string): Result<ActivityFields> {
  const nama = raw.nama.trim();
  if (!nama) return { ok: false, error: "Nama aktivitas wajib diisi." };
  if (nama.length > 200) return { ok: false, error: "Nama aktivitas maksimal 200 karakter." };
  for (const [label, v] of [["Rencana mulai", raw.rencana_mulai], ["Rencana selesai", raw.rencana_selesai]] as const) {
    if (!isIsoDate(v)) return { ok: false, error: `${label} wajib diisi dengan tanggal yang valid.` };
  }
  for (const [label, v] of [["Aktual mulai", raw.aktual_mulai], ["Aktual selesai", raw.aktual_selesai]] as const) {
    if (v !== null && !isIsoDate(v)) return { ok: false, error: `${label} bukan tanggal yang valid.` };
  }
  if (raw.rencana_selesai < raw.rencana_mulai) return { ok: false, error: "Rencana selesai tidak boleh lebih awal dari rencana mulai." };
  if (!Number.isFinite(raw.persen_selesai) || raw.persen_selesai < 0 || raw.persen_selesai > 100) return { ok: false, error: "Persen selesai harus antara 0 dan 100." };
  if (raw.kategori !== null && !(MEP as readonly string[]).includes(raw.kategori)) return { ok: false, error: "Kategori tidak dikenal." };

  let { aktual_mulai, aktual_selesai, persen_selesai } = raw;
  persen_selesai = Math.round(persen_selesai * 100) / 100;

  if (aktual_selesai !== null) {
    if (persen_selesai !== 100) return { ok: false, error: "Kosongkan tanggal selesai aktual bila persen belum 100%, atau isi persen 100%." };
    if (aktual_mulai === null) return { ok: false, error: "Isi tanggal mulai aktual untuk aktivitas yang sudah selesai." };
  }
  if (persen_selesai === 100 && aktual_selesai === null) {
    aktual_mulai = aktual_mulai ?? minDate(raw.rencana_mulai, today);
    aktual_selesai = today >= aktual_mulai ? today : aktual_mulai;
  }
  if (persen_selesai > 0 && aktual_mulai === null) aktual_mulai = minDate(raw.rencana_mulai, today);
  if (aktual_mulai !== null && aktual_selesai !== null && aktual_selesai < aktual_mulai) return { ok: false, error: "Aktual selesai tidak boleh lebih awal dari aktual mulai." };

  return { ok: true, data: { nama, kategori: raw.kategori, rencana_mulai: raw.rencana_mulai, rencana_selesai: raw.rencana_selesai, aktual_mulai, aktual_selesai, persen_selesai } };
}

export function validateActivityForm(fd: FormData, today: string): Result<ActivityFields> {
  const k = str(fd.get("kategori"));
  const persenRaw = str(fd.get("persen_selesai")).replace(",", ".");
  const selesai = dateOrNull(str(fd.get("aktual_selesai")));
  return normalizeActivity({
    nama: str(fd.get("nama")),
    kategori: k === "" ? null : (k as MepCategory),
    rencana_mulai: str(fd.get("rencana_mulai")),
    rencana_selesai: str(fd.get("rencana_selesai")),
    aktual_mulai: dateOrNull(str(fd.get("aktual_mulai"))),
    aktual_selesai: selesai,
    persen_selesai: persenRaw === "" ? (selesai ? 100 : 0) : Number(persenRaw),
  }, today);
}

/** Tindakan cepat satu klik pada kartu aktivitas. */
export function patchStart(a: ActivityFields, today: string): Result<ActivityFields> {
  return normalizeActivity({ ...a, aktual_mulai: a.aktual_mulai ?? today }, today);
}
export function patchProgress(a: ActivityFields, persen: number, today: string): Result<ActivityFields> {
  return normalizeActivity({ ...a, persen_selesai: persen, aktual_selesai: persen === 100 ? a.aktual_selesai : null }, today);
}
export const patchFinish = (a: ActivityFields, today: string) => patchProgress(a, 100, today);

export interface MilestoneFields { nama: string; tanggal: string }
export function validateMilestoneForm(fd: FormData): Result<MilestoneFields> {
  const nama = str(fd.get("nama")), tanggal = str(fd.get("tanggal"));
  if (!nama) return { ok: false, error: "Nama milestone wajib diisi." };
  if (nama.length > 200) return { ok: false, error: "Nama milestone maksimal 200 karakter." };
  if (!isIsoDate(tanggal)) return { ok: false, error: "Tanggal milestone wajib diisi dengan tanggal yang valid." };
  return { ok: true, data: { nama, tanggal } };
}
