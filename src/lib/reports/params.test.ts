import { describe, expect, it } from "vitest";
import { REPORTS, reportBySlug } from "./catalog";
import { filterArgs, monthEnd, monthStart, parseReportParams, toQuery } from "./params";
import { weighted } from "./data";

const NOW = new Date("2026-12-23T03:00:00Z"); // Rabu 23 Des 2026 10.00 WIB

describe("katalog laporan", () => {
  it("sembilan laporan dengan slug unik dan tiga format", () => {
    expect(REPORTS).toHaveLength(9);
    expect(new Set(REPORTS.map((r) => r.slug)).size).toBe(9);
    expect(REPORTS.every((r) => r.formats.join() === "xlsx,pdf,csv" && r.nama && r.ringkas)).toBe(true);
    expect(reportBySlug("deviasi")?.nama).toBe("Laporan Deviasi");
    expect(reportBySlug("tidak-ada")).toBeNull();
  });
  it("jenis periode: harian=tanggal, mingguan=minggu, bulanan=bulan, lainnya tanpa periode", () => {
    expect(REPORTS.map((r) => [r.slug, r.periode]).filter(([, p]) => p !== "tidak")).toEqual([["harian", "tanggal"], ["mingguan", "minggu"], ["bulanan", "bulan"]]);
  });
});

describe("parseReportParams", () => {
  it("nilai bawaan: hari ini (WIB), Senin minggu ini, bulan ini, status aktif", () => {
    expect(parseReportParams({}, NOW)).toEqual({ wilayah: null, area: null, pm: null, jenis: null, tahun: null, status: "aktif", tanggal: "2026-12-23", minggu: "2026-12-21", bulan: "2026-12" });
  });
  it("tanggal masa depan atau tidak valid kembali ke hari ini; minggu dinormalkan ke Senin; bulan tidak valid ke bulan ini", () => {
    const p = parseReportParams({ tanggal: "2999-01-01", minggu: "2026-12-16", bulan: "2026-13" }, NOW);
    expect(p).toMatchObject({ tanggal: "2026-12-23", minggu: "2026-12-14", bulan: "2026-12" });
    expect(parseReportParams({ tanggal: "kemarin", minggu: "x", bulan: "x" }, NOW)).toMatchObject({ tanggal: "2026-12-23", minggu: "2026-12-21", bulan: "2026-12" });
    expect(parseReportParams({ tanggal: "2026-12-01", bulan: "2026-03" }, NOW)).toMatchObject({ tanggal: "2026-12-01", bulan: "2026-03" });
  });
  it("filter angka hanya menerima bilangan bulat positif; status tidak dikenal menjadi aktif", () => {
    const p = parseReportParams({ wilayah: "3", area: "-1", pm: "abc", jenis: "2.5", tahun: "2026", status: "hack" }, NOW);
    expect(p).toMatchObject({ wilayah: 3, area: null, pm: null, jenis: null, tahun: 2026, status: "aktif" });
  });
  it("argumen RPC dan kueri tautan unduh", () => {
    const p = parseReportParams({ wilayah: "3", status: "semua" }, NOW);
    expect(filterArgs(p)).toEqual({ p_region: 3, p_area: null, p_pm: null, p_type: null, p_tahun: null, p_status: "semua" });
    expect(toQuery(p, { format: "pdf" })).toBe("wilayah=3&status=semua&tanggal=2026-12-23&minggu=2026-12-21&bulan=2026-12&format=pdf");
  });
  it("monthStart/monthEnd termasuk Februari kabisat dan akhir tahun", () => {
    expect(monthStart("2026-12")).toBe("2026-12-01");
    expect(monthEnd("2026-12")).toBe("2026-12-31");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
    expect(monthEnd("2026-02")).toBe("2026-02-28");
  });
});

describe("weighted", () => {
  it("rata-rata berbobot, mengabaikan null dan bobot tak positif", () => {
    const rows = [{ v: 60, w: 100 }, { v: 100, w: 300 }, { v: null, w: 500 }, { v: 10, w: 0 }, { v: 20, w: -5 }];
    expect(weighted(rows, (r) => r.v, (r) => r.w)).toBeCloseTo(90, 6);
    expect(weighted([], () => 1, () => 1)).toBeNull();
    expect(weighted([{ v: null, w: 1 }], (r) => r.v, (r) => r.w)).toBeNull();
  });
});
