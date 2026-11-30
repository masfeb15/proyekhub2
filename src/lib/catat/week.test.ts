import { describe, expect, it } from "vitest";
import { addDays, currentWeek, isMonday, mondayOf, todayIso, weekLabel, weekOptions } from "./week";

describe("minggu pelaporan", () => {
  it("mondayOf: Senin tetap, hari lain mundur ke Senin, Minggu masuk minggu sebelumnya", () => {
    expect(mondayOf("2026-11-23")).toBe("2026-11-23"); // Senin
    expect(mondayOf("2026-11-25")).toBe("2026-11-23"); // Rabu
    expect(mondayOf("2026-11-28")).toBe("2026-11-23"); // Sabtu
    expect(mondayOf("2026-11-29")).toBe("2026-11-23"); // Minggu
    expect(mondayOf("2026-01-01")).toBe("2025-12-29"); // lintas tahun
  });
  it("addDays lintas bulan", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("todayIso memakai WIB (UTC+7)", () => {
    expect(todayIso(new Date("2026-11-22T20:00:00Z"))).toBe("2026-11-23"); // 03.00 WIB hari berikutnya
    expect(todayIso(new Date("2026-11-22T10:00:00Z"))).toBe("2026-11-22");
  });
  it("currentWeek dan weekOptions", () => {
    expect(currentWeek(new Date("2026-11-25T03:00:00Z"))).toBe("2026-11-23");
    expect(weekOptions(new Date("2026-11-25T03:00:00Z"), 2)).toEqual(["2026-11-23", "2026-11-16", "2026-11-09"]);
  });
  it("label dan isMonday", () => {
    expect(weekLabel("2026-11-23")).toBe("23 Nov – 28 Nov 2026");
    expect(isMonday("2026-11-23")).toBe(true);
    expect(isMonday("2026-11-24")).toBe(false);
  });
  it("tanggal tidak valid dilempar", () => {
    expect(() => mondayOf("kemarin")).toThrow();
  });
});
