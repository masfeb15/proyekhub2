import { isoDate, num } from "@/lib/import/cells";

export const LIFECYCLE = ["planning", "in_progress", "completed", "cancelled"] as const;
export const LIFECYCLE_LABEL: Record<(typeof LIFECYCLE)[number], string> = {
  planning: "Planning",
  in_progress: "In Progress",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const KATEGORI_USAHA = ["PROYEK", "ALKES", "MOT"] as const;
export const RETENSI = ["berjalan", "selesai"] as const;

export interface ProjectInput {
  kode: string;
  nama: string;
  nama_pekerjaan: string | null;
  kode_spi: string | null;
  lokasi: string | null;
  tahun_kontrak: number | null;
  region_id: number | null;
  area_id: number | null;
  type_id: number | null;
  pm_id: number | null;
  kategori_usaha: string | null;
  pic_sales: string | null;
  korwil_teknik: string | null;
  lifecycle_status: (typeof LIFECYCLE)[number];
  retensi_status: string | null;
  tgl_mulai: string | null;
  target_selesai: string | null;
  tgl_bast: string | null;
  nilai_kontrak: number;
  ppn_rate: number;
}

export type FormErrors = Partial<Record<keyof ProjectInput, string>>;
export type ValidationResult = { ok: true; data: ProjectInput } | { ok: false; errors: FormErrors };

const text = (raw: Record<string, string | undefined>, k: string): string | null => {
  const v = (raw[k] ?? "").replace(/\s+/g, " ").trim();
  return v === "" ? null : v;
};
const id = (raw: Record<string, string | undefined>, k: string): number | null => {
  const n = Number(raw[k]);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function validateProjectForm(raw: Record<string, string | undefined>): ValidationResult {
  const errors: FormErrors = {};

  const kode = text(raw, "kode");
  if (!kode) errors.kode = "Kode proyek wajib diisi.";
  else if (kode.length > 60) errors.kode = "Kode terlalu panjang (maks. 60 karakter).";
  const nama = text(raw, "nama");
  if (!nama) errors.nama = "Nama proyek wajib diisi.";
  else if (nama.length > 300) errors.nama = "Nama terlalu panjang (maks. 300 karakter).";

  let tahun: number | null = null;
  if (text(raw, "tahun_kontrak")) {
    const t = num(raw.tahun_kontrak);
    if (t === null || !Number.isInteger(t) || t < 2000 || t > 2100) errors.tahun_kontrak = "Tahun harus antara 2000 dan 2100.";
    else tahun = t;
  }

  const dates: Record<"tgl_mulai" | "target_selesai" | "tgl_bast", string | null> = { tgl_mulai: null, target_selesai: null, tgl_bast: null };
  for (const k of ["tgl_mulai", "target_selesai", "tgl_bast"] as const) {
    if (text(raw, k)) {
      const d = isoDate(raw[k]);
      if (d.invalid || !d.value) errors[k] = "Tanggal tidak valid.";
      else dates[k] = d.value;
    }
  }
  if (!errors.tgl_mulai && !errors.target_selesai && dates.tgl_mulai && dates.target_selesai && dates.target_selesai < dates.tgl_mulai)
    errors.target_selesai = "Target selesai tidak boleh sebelum tanggal mulai.";
  if (!errors.tgl_mulai && !errors.tgl_bast && dates.tgl_mulai && dates.tgl_bast && dates.tgl_bast < dates.tgl_mulai)
    errors.tgl_bast = "Tanggal BAST tidak boleh sebelum tanggal mulai.";

  let nilai = 0;
  if (text(raw, "nilai_kontrak")) {
    const n = num(raw.nilai_kontrak);
    if (n === null || n < 0) errors.nilai_kontrak = "Nilai kontrak harus berupa angka (tidak negatif).";
    else nilai = n;
  }
  let ppn = 11;
  if (text(raw, "ppn_rate")) {
    const n = num(raw.ppn_rate);
    if (n === null || n < 0 || n > 100) errors.ppn_rate = "PPN harus antara 0 dan 100.";
    else ppn = n;
  }

  const life = raw.lifecycle_status as ProjectInput["lifecycle_status"];
  if (!LIFECYCLE.includes(life)) errors.lifecycle_status = "Pilih status proyek.";
  const kat = text(raw, "kategori_usaha");
  if (kat && !(KATEGORI_USAHA as readonly string[]).includes(kat)) errors.kategori_usaha = "Kategori tidak dikenal.";
  const ret = text(raw, "retensi_status");
  if (ret && !(RETENSI as readonly string[]).includes(ret)) errors.retensi_status = "Status retensi tidak dikenal.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    data: {
      kode: kode!,
      nama: nama!,
      nama_pekerjaan: text(raw, "nama_pekerjaan"),
      kode_spi: text(raw, "kode_spi"),
      lokasi: text(raw, "lokasi"),
      tahun_kontrak: tahun,
      region_id: id(raw, "region_id"),
      area_id: id(raw, "area_id"),
      type_id: id(raw, "type_id"),
      pm_id: id(raw, "pm_id"),
      kategori_usaha: kat,
      pic_sales: text(raw, "pic_sales"),
      korwil_teknik: text(raw, "korwil_teknik"),
      lifecycle_status: life,
      retensi_status: ret,
      tgl_mulai: dates.tgl_mulai,
      target_selesai: dates.target_selesai,
      tgl_bast: dates.tgl_bast,
      nilai_kontrak: nilai,
      ppn_rate: ppn,
    },
  };
}
