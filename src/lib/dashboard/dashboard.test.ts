import { describe, expect, it } from "vitest";
import { dashHref, drillHref, parseDashParams, toRpcArgs } from "./params";
import { normalizeDashboard } from "./types";
import { mergeSCurve, monthlyFromSeries, withOrigin } from "./charts";

describe("parameter dashboard", () => {
  it("nilai bawaan dan penolakan nilai tidak valid", () => {
    expect(parseDashParams({})).toEqual({ wilayah: null, area: null, pm: null, jenis: null, tahun: null, status: "aktif", minggu: 26, grup: "wilayah" });
    expect(parseDashParams({ status: "x", minggu: "7", grup: "hack", wilayah: "-1", tahun: "abc" })).toMatchObject({ status: "aktif", minggu: 26, grup: "wilayah", wilayah: null, tahun: null });
  });
  it("membaca filter valid dan memetakannya ke argumen RPC", () => {
    const p = parseDashParams({ wilayah: "2", area: "5", pm: "9", jenis: "3", tahun: "2026", status: "semua", minggu: "52", grup: "pm" });
    expect(p).toMatchObject({ wilayah: 2, area: 5, pm: 9, jenis: 3, tahun: 2026, status: "semua", minggu: 52, grup: "pm" });
    expect(toRpcArgs(p)).toEqual({ p_region: 2, p_area: 5, p_pm: 9, p_type: 3, p_tahun: 2026, p_status: "semua", p_weeks: 52, p_limit: 10 });
  });
  it("tautan penelusuran membawa filter dan hanya yang bukan bawaan", () => {
    const p = parseDashParams({ wilayah: "2", status: "semua" });
    expect(drillHref("/proyek", p, { health: "critical" })).toBe("/proyek?wilayah=2&status=semua&health=critical");
    expect(drillHref("/proyek", parseDashParams({}))).toBe("/proyek");
    expect(dashHref(parseDashParams({}))).toBe("/");
    expect(dashHref(p, { grup: "pm" })).toBe("/?wilayah=2&status=semua&grup=pm");
  });
});

describe("normalizeDashboard", () => {
  it("mengubah teks numerik menjadi angka, mempertahankan null, dan melengkapi bagian yang hilang", () => {
    const d = normalizeDashboard({ kpi: { jumlah: 3, aktif: "3", nilai_kontrak: "600000000.00", progres_aktual: "90.0000", progres_target: null }, series: [{ minggu: "2026-11-23", target: "100.0000", aktual: null, n_target: 4, n_aktual: 0 }] });
    expect(d.kpi).toMatchObject({ jumlah: 3, aktif: 3, nilai_kontrak: 600000000, progres_aktual: 90, progres_target: null, critical: 0 });
    expect(d.series[0]).toEqual({ minggu: "2026-11-23", target: 100, aktual: null, n_target: 4, n_aktual: 0 });
    expect(d.grup.pm).toEqual([]);
    expect(normalizeDashboard(null).kpi.jumlah).toBe(0);
  });
});

describe("grafik", () => {
  it("mergeSCurve: gabungan minggu terurut, aktual hanya pada minggu laporan", () => {
    const pts = mergeSCurve([{ tanggal_minggu: "2026-11-09", target_kumulatif: 30 }, { tanggal_minggu: "2026-11-02", target_kumulatif: 10 }, { tanggal_minggu: "2026-11-16", target_kumulatif: 60 }], [{ tanggal_minggu: "2026-11-09", aktual_kumulatif: 25 }]);
    expect(pts.map((p) => [p.minggu, p.target, p.aktual])).toEqual([["2026-11-02", 10, null], ["2026-11-09", 30, 25], ["2026-11-16", 60, null]]);
    expect(pts[0].label).toBe("2 Nov");
  });
  it("laporan di luar rentang target tetap muncul", () => {
    const pts = mergeSCurve([{ tanggal_minggu: "2026-11-02", target_kumulatif: 10 }], [{ tanggal_minggu: "2026-12-14", aktual_kumulatif: 40 }]);
    expect(pts.at(-1)).toMatchObject({ minggu: "2026-12-14", target: null, aktual: 40 });
  });
  it("withOrigin menambah titik 0% satu minggu sebelum data pertama", () => {
    const pts = withOrigin(mergeSCurve([{ tanggal_minggu: "2026-11-09", target_kumulatif: 30 }], []));
    expect(pts[0]).toMatchObject({ minggu: "2026-11-02", target: 0, aktual: 0 });
    expect(withOrigin([])).toEqual([]);
  });
  it("monthlyFromSeries: nilai minggu terakhir yang berdata pada tiap bulan, lewati minggu kosong", () => {
    const m = monthlyFromSeries([
      { minggu: "2026-10-05", target: 10, aktual: 8 }, { minggu: "2026-10-26", target: 30, aktual: 20 }, { minggu: "2026-11-02", target: null, aktual: null },
      { minggu: "2026-11-16", target: 60, aktual: null }, { minggu: "2026-11-23", target: 70, aktual: 40 },
    ]);
    expect(m).toEqual([{ bulan: "2026-10", label: "Okt 26", target: 30, aktual: 20 }, { bulan: "2026-11", label: "Nov 26", target: 70, aktual: 40 }]);
  });
});
