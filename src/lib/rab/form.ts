import { num } from "@/lib/import/cells";
import { MEP, type MepCategory } from "@/lib/import/rab";

export interface ItemInput {
  kode: string;
  uraian: string;
  satuan: string | null;
  volume: number;
  harga_satuan: number;
  nilai: number | null; // null = hitung dari volume × harga
  kategori: MepCategory;
}
export interface SectionInput {
  nomor: string;
  nama: string;
  kategori: MepCategory;
}
export type Errors<T> = Partial<Record<keyof T, string>>;

const t = (raw: Record<string, string | undefined>, k: string) => {
  const v = (raw[k] ?? "").replace(/\s+/g, " ").trim();
  return v === "" ? null : v;
};

export function validateItemForm(raw: Record<string, string | undefined>): { ok: true; data: ItemInput } | { ok: false; errors: Errors<ItemInput> } {
  const errors: Errors<ItemInput> = {};
  const kode = t(raw, "kode");
  if (!kode) errors.kode = "Kode wajib diisi.";
  else if (kode.length > 40) errors.kode = "Kode terlalu panjang.";
  const uraian = t(raw, "uraian");
  if (!uraian) errors.uraian = "Uraian wajib diisi.";
  else if (uraian.length > 500) errors.uraian = "Uraian terlalu panjang (maks. 500 karakter).";
  const volume = t(raw, "volume") ? num(raw.volume) : 0;
  if (volume === null || volume < 0) errors.volume = "Volume harus angka (tidak negatif).";
  const harga = t(raw, "harga_satuan") ? num(raw.harga_satuan) : 0;
  if (harga === null || harga < 0) errors.harga_satuan = "Harga satuan harus angka (tidak negatif).";
  let nilai: number | null = null;
  if (t(raw, "nilai")) {
    const n = num(raw.nilai);
    if (n === null || n < 0) errors.nilai = "Nilai harus angka (tidak negatif).";
    else nilai = n;
  }
  const kategori = (t(raw, "kategori") ?? "other") as MepCategory;
  if (!(MEP as readonly string[]).includes(kategori)) errors.kategori = "Kategori tidak dikenal.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { kode: kode!, uraian: uraian!, satuan: t(raw, "satuan"), volume: volume!, harga_satuan: harga!, nilai, kategori } };
}

export function validateSectionForm(raw: Record<string, string | undefined>): { ok: true; data: SectionInput } | { ok: false; errors: Errors<SectionInput> } {
  const errors: Errors<SectionInput> = {};
  const nomor = t(raw, "nomor");
  if (!nomor) errors.nomor = "Nomor bagian wajib diisi (mis. I, II).";
  else if (nomor.length > 12) errors.nomor = "Nomor bagian terlalu panjang.";
  const nama = t(raw, "nama");
  if (!nama) errors.nama = "Nama bagian wajib diisi.";
  const kategori = (t(raw, "kategori") ?? "other") as MepCategory;
  if (!(MEP as readonly string[]).includes(kategori)) errors.kategori = "Kategori tidak dikenal.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { nomor: nomor!, nama: nama!, kategori } };
}
