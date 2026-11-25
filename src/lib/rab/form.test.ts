import { describe, expect, it } from "vitest";
import { validateItemForm, validateSectionForm } from "./form";

describe("validateItemForm", () => {
  it("menerima item lengkap dengan format Indonesia", () => {
    const r = validateItemForm({ kode: "II.3", uraian: "Pipa 3/8", satuan: "m", volume: "95,4", harga_satuan: "165.000", kategori: "medical_gas" });
    expect(r.ok && r.data).toMatchObject({ kode: "II.3", volume: 95.4, harga_satuan: 165000, nilai: null, kategori: "medical_gas" });
  });
  it("nilai boleh dikosongkan (dihitung otomatis) atau diisi eksplisit", () => {
    expect(validateItemForm({ kode: "A", uraian: "x", volume: "2", harga_satuan: "10" })).toMatchObject({ ok: true, data: { nilai: null } });
    expect(validateItemForm({ kode: "A", uraian: "x", volume: "2", harga_satuan: "10", nilai: "58.374.647" })).toMatchObject({ ok: true, data: { nilai: 58374647 } });
  });
  it("menolak kode/uraian kosong dan angka tidak valid", () => {
    const r = validateItemForm({ kode: "", uraian: "", volume: "abc", harga_satuan: "-1", nilai: "x" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["harga_satuan", "kode", "nilai", "uraian", "volume"]);
  });
  it("kategori tidak dikenal ditolak", () => {
    expect(validateItemForm({ kode: "A", uraian: "x", kategori: "lain" }).ok).toBe(false);
  });
});

describe("validateSectionForm", () => {
  it("nomor dan nama wajib", () => {
    expect(validateSectionForm({ nomor: "II", nama: "INSTALASI", kategori: "hvac" })).toMatchObject({ ok: true, data: { nomor: "II", kategori: "hvac" } });
    expect(validateSectionForm({ nomor: " ", nama: "" }).ok).toBe(false);
  });
});
