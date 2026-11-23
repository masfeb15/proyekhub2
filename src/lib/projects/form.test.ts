import { describe, expect, it } from "vitest";
import { validateProjectForm } from "./form";

const base = { kode: "11480156", nama: "RS Contoh", lifecycle_status: "in_progress" };

describe("validateProjectForm", () => {
  it("menerima data minimal", () => {
    const r = validateProjectForm(base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data).toMatchObject({ kode: "11480156", nama: "RS Contoh", nilai_kontrak: 0, ppn_rate: 11, tgl_mulai: null, region_id: null });
  });
  it("kode dan nama wajib", () => {
    const r = validateProjectForm({ ...base, kode: " ", nama: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["kode", "nama"]);
  });
  it("tanggal dan urutannya divalidasi", () => {
    let r = validateProjectForm({ ...base, tgl_mulai: "2026-11-01", target_selesai: "2026-10-01" });
    expect(!r.ok && r.errors.target_selesai).toBeTruthy();
    r = validateProjectForm({ ...base, tgl_mulai: "bukan" });
    expect(!r.ok && r.errors.tgl_mulai).toBeTruthy();
    r = validateProjectForm({ ...base, tgl_mulai: "2026-11-01", target_selesai: "2026-12-31", tgl_bast: "2027-01-10" });
    expect(r.ok).toBe(true);
  });
  it("nilai kontrak menerima format Indonesia", () => {
    const r = validateProjectForm({ ...base, nilai_kontrak: "1.892.684.246" });
    expect(r.ok && r.data.nilai_kontrak).toBe(1892684246);
    expect(validateProjectForm({ ...base, nilai_kontrak: "abc" }).ok).toBe(false);
    expect(validateProjectForm({ ...base, nilai_kontrak: "-5" }).ok).toBe(false);
  });
  it("tahun, status, dan PPN divalidasi", () => {
    expect(validateProjectForm({ ...base, tahun_kontrak: "1999" }).ok).toBe(false);
    expect(validateProjectForm({ ...base, lifecycle_status: "x" }).ok).toBe(false);
    expect(validateProjectForm({ ...base, ppn_rate: "150" }).ok).toBe(false);
    expect(validateProjectForm({ ...base, kategori_usaha: "LAIN" }).ok).toBe(false);
  });
});
