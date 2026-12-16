import { describe, expect, it } from "vitest";
import { isIsoDate, normalizeActivity, patchFinish, patchProgress, patchStart, validateActivityForm, validateMilestoneForm, type ActivityFields } from "./form";
import { clip, dayIndex, layoutGantt, type GAct, type GMs } from "./gantt";

const TODAY = "2026-12-15";
const base: ActivityFields = { nama: "Pipa", kategori: "plumbing", rencana_mulai: "2026-12-01", rencana_selesai: "2026-12-31", aktual_mulai: null, aktual_selesai: null, persen_selesai: 0 };
const ok = (r: ReturnType<typeof normalizeActivity>) => { if (!r.ok) throw new Error(r.error); return r.data; };
const err = (r: ReturnType<typeof normalizeActivity>) => (r.ok ? "" : r.error);
const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f; };

describe("validasi tanggal", () => {
  it("isIsoDate menolak tanggal tidak nyata", () => {
    expect(isIsoDate("2026-12-15")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("15-12-2026")).toBe(false);
    expect(isIsoDate("")).toBe(false);
  });
});

describe("normalizeActivity (mencerminkan constraint database)", () => {
  it("aktivitas baru tanpa aktual lolos apa adanya", () => {
    expect(ok(normalizeActivity(base, TODAY))).toMatchObject({ aktual_mulai: null, aktual_selesai: null, persen_selesai: 0 });
  });
  it("persen > 0 tanpa tanggal mulai aktual: diisi min(rencana mulai, hari ini) agar lolos chk_act_mulai", () => {
    expect(ok(normalizeActivity({ ...base, persen_selesai: 30 }, TODAY)).aktual_mulai).toBe("2026-12-01");
    expect(ok(normalizeActivity({ ...base, rencana_mulai: "2027-01-10", rencana_selesai: "2027-01-20", persen_selesai: 30 }, TODAY)).aktual_mulai).toBe(TODAY);
  });
  it("persen 100 melengkapi tanggal aktual selesai (lolos chk_act_selesai)", () => {
    const r = ok(normalizeActivity({ ...base, persen_selesai: 100 }, TODAY));
    expect(r).toMatchObject({ aktual_mulai: "2026-12-01", aktual_selesai: TODAY, persen_selesai: 100 });
  });
  it("aktual selesai diisi tetapi persen < 100: ditolak dengan petunjuk", () => {
    expect(err(normalizeActivity({ ...base, aktual_mulai: "2026-12-02", aktual_selesai: "2026-12-10", persen_selesai: 80 }, TODAY))).toContain("Kosongkan tanggal selesai aktual");
  });
  it("aktual selesai tanpa aktual mulai ditolak; urutan tanggal salah ditolak", () => {
    expect(err(normalizeActivity({ ...base, aktual_selesai: "2026-12-10", persen_selesai: 100 }, TODAY))).toContain("tanggal mulai aktual");
    expect(err(normalizeActivity({ ...base, aktual_mulai: "2026-12-10", aktual_selesai: "2026-12-05", persen_selesai: 100 }, TODAY))).toContain("tidak boleh lebih awal");
    expect(err(normalizeActivity({ ...base, rencana_selesai: "2026-11-30" }, TODAY))).toContain("Rencana selesai");
  });
  it("nama, persen, kategori, dan tanggal tidak valid ditolak", () => {
    expect(err(normalizeActivity({ ...base, nama: "  " }, TODAY))).toContain("Nama");
    expect(err(normalizeActivity({ ...base, persen_selesai: 120 }, TODAY))).toContain("0 dan 100");
    expect(err(normalizeActivity({ ...base, rencana_mulai: "kemarin" }, TODAY))).toContain("Rencana mulai");
    expect(err(normalizeActivity({ ...base, kategori: "xyz" as never }, TODAY))).toContain("Kategori");
  });
});

describe("validateActivityForm", () => {
  it("membaca formulir (persen format koma, kategori kosong = null)", () => {
    const r = ok(validateActivityForm(fd({ nama: " Instalasi ", kategori: "", rencana_mulai: "2026-12-01", rencana_selesai: "2026-12-31", persen_selesai: "33,5", aktual_mulai: "2026-12-02", aktual_selesai: "" }), TODAY));
    expect(r).toMatchObject({ nama: "Instalasi", kategori: null, persen_selesai: 33.5, aktual_mulai: "2026-12-02", aktual_selesai: null });
  });
  it("persen kosong + aktual selesai terisi ⇒ 100%; persen kosong tanpa aktual ⇒ 0", () => {
    expect(ok(validateActivityForm(fd({ nama: "A", rencana_mulai: "2026-12-01", rencana_selesai: "2026-12-31", aktual_mulai: "2026-12-02", aktual_selesai: "2026-12-10", persen_selesai: "" }), TODAY)).persen_selesai).toBe(100);
    expect(ok(validateActivityForm(fd({ nama: "A", rencana_mulai: "2026-12-01", rencana_selesai: "2026-12-31" }), TODAY)).persen_selesai).toBe(0);
  });
});

describe("tindakan cepat", () => {
  it("Mulai: mengisi aktual mulai hari ini sekali saja", () => {
    expect(ok(patchStart(base, TODAY)).aktual_mulai).toBe(TODAY);
    expect(ok(patchStart({ ...base, aktual_mulai: "2026-12-03" }, TODAY)).aktual_mulai).toBe("2026-12-03");
  });
  it("Persen: otomatis memulai; turun dari 100 membuka kembali aktivitas", () => {
    const p = ok(patchProgress(base, 40, TODAY)); expect(p).toMatchObject({ persen_selesai: 40, aktual_mulai: "2026-12-01", aktual_selesai: null });
    const done = ok(patchFinish(p, TODAY)); expect(done).toMatchObject({ persen_selesai: 100, aktual_selesai: TODAY });
    expect(ok(patchProgress(done, 90, TODAY))).toMatchObject({ persen_selesai: 90, aktual_selesai: null });
  });
  it("Selesai mempertahankan tanggal selesai aktual yang sudah ada", () => {
    expect(ok(patchFinish({ ...base, aktual_mulai: "2026-12-02", aktual_selesai: "2026-12-10", persen_selesai: 100 }, TODAY)).aktual_selesai).toBe("2026-12-10");
  });
});

describe("validateMilestoneForm", () => {
  it("valid dan tidak valid", () => {
    expect(validateMilestoneForm(fd({ nama: " BAST ", tanggal: "2026-12-31" }))).toEqual({ ok: true, data: { nama: "BAST", tanggal: "2026-12-31" } });
    expect(validateMilestoneForm(fd({ nama: "", tanggal: "2026-12-31" })).ok).toBe(false);
    expect(validateMilestoneForm(fd({ nama: "X", tanggal: "31/12/2026" })).ok).toBe(false);
  });
});

const act = (o: Partial<GAct> & { id: number }): GAct => ({ nama: "A", urutan: o.id, rencana_mulai: "2026-12-01", rencana_selesai: "2026-12-10", aktual_mulai: null, aktual_selesai: null, persen_selesai: 0, status: "belum_mulai", ...o });
describe("layoutGantt", () => {
  it("tanpa data menghasilkan null", () => { expect(layoutGantt([], [], TODAY)).toBeNull(); });
  it("rentang mencakup semua tanggal + hari ini dengan bantalan 3 hari; posisi sebanding hari", () => {
    const g = layoutGantt([act({ id: 1, rencana_mulai: "2026-12-01", rencana_selesai: "2026-12-10" }), act({ id: 2, rencana_mulai: "2026-12-11", rencana_selesai: "2026-12-31" })], [], "2026-12-15")!;
    expect(g.rangeStart).toBe("2026-11-28");
    expect(g.rangeEnd).toBe("2027-01-03");
    const [r1, r2] = g.rows;
    expect(r1.plan.x).toBeCloseTo(g.labelW + dayIndex(g.rangeStart, "2026-12-01") * g.pxPerDay);
    expect(r1.plan.w).toBeCloseTo(10 * g.pxPerDay);                    // 1..10 Des inklusif
    expect(r2.plan.x).toBeCloseTo(r1.plan.x + r1.plan.w);             // berurutan tanpa celah
    expect(g.width).toBeGreaterThan(g.labelW + g.days * g.pxPerDay);
  });
  it("lebar bagian selesai sebanding persen; batang aktual berjalan sampai hari ini bila belum selesai", () => {
    const g = layoutGantt([act({ id: 1, persen_selesai: 25, aktual_mulai: "2026-12-03", status: "berjalan" })], [], "2026-12-08")!;
    const r = g.rows[0];
    expect(r.done.w).toBeCloseTo(r.plan.w * 0.25);
    expect(r.actual!.w).toBeCloseTo(6 * g.pxPerDay);                   // 3..8 Des inklusif
    expect(r.actual!.x).toBeCloseTo(g.labelW + dayIndex(g.rangeStart, "2026-12-03") * g.pxPerDay);
  });
  it("aktivitas selesai memakai tanggal aktual selesai; belum mulai tanpa batang aktual", () => {
    const g = layoutGantt([act({ id: 1, aktual_mulai: "2026-12-02", aktual_selesai: "2026-12-05", persen_selesai: 100, status: "selesai" }), act({ id: 2 })], [], "2026-12-15")!;
    expect(g.rows[0].actual!.w).toBeCloseTo(4 * g.pxPerDay);
    expect(g.rows[1].actual).toBeNull();
  });
  it("milestone berada di baris atas; garis hari ini dan penanda bulan dihitung", () => {
    const ms: GMs[] = [{ id: 1, nama: "BAST", tanggal: "2026-12-31", tercapai: false, status: "akan_datang" }];
    const g = layoutGantt([act({ id: 1 })], ms, "2026-12-15")!;
    expect(g.milestones).toHaveLength(1);
    expect(g.milestones[0].y).toBeLessThan(g.rows[0].y);
    expect(g.months.map((m) => m.label)).toEqual(["Des 26", "Jan 27"]);
    expect(g.today).toBeCloseTo(g.labelW + dayIndex(g.rangeStart, "2026-12-15") * g.pxPerDay + g.pxPerDay / 2);
  });
  it("proyek panjang: skala dibatasi minimal 2 px/hari; proyek pendek maksimal 16 px/hari", () => {
    expect(layoutGantt([act({ id: 1, rencana_mulai: "2026-01-01", rencana_selesai: "2028-12-31" })], [], "2026-12-15")!.pxPerDay).toBe(2);
    expect(layoutGantt([act({ id: 1, rencana_mulai: "2026-12-14", rencana_selesai: "2026-12-16" })], [], "2026-12-15")!.pxPerDay).toBe(16);
  });
  it("urutan baris mengikuti urutan lalu tanggal mulai; hari ini di luar rentang tetap menambah rentang", () => {
    const g = layoutGantt([act({ id: 1, urutan: 20 }), act({ id: 2, urutan: 10, rencana_mulai: "2026-12-05", rencana_selesai: "2026-12-06" })], [], "2027-02-01")!;
    expect(g.rows.map((r) => r.id)).toEqual([2, 1]);
    expect(g.rangeEnd >= "2027-02-01").toBe(true);
  });
  it("clip memotong label panjang", () => { expect(clip("Instalasi gas medis lantai 3", 12)).toBe("Instalasi g…"); expect(clip("Pendek", 12)).toBe("Pendek"); });
});
