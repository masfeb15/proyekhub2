import { describe, expect, it } from "vitest";
import { isoDate, num, str } from "./cells";

describe("num", () => {
  it("angka dan teks berformat Indonesia/Inggris", () => {
    expect(num(73202000)).toBe(73202000);
    expect(num("73202000")).toBe(73202000);
    expect(num("1.234.567")).toBe(1234567);
    expect(num("1,234,567")).toBe(1234567);
    expect(num("1.234,56")).toBe(1234.56);
    expect(num("1,234.56")).toBe(1234.56);
    expect(num("Rp 5.000")).toBe(5000);
    expect(num("12,5")).toBe(12.5);
    expect(num("(1.000)")).toBe(-1000);
  });
  it("nilai kosong atau bukan angka menjadi null", () => {
    expect(num(null)).toBeNull();
    expect(num("")).toBeNull();
    expect(num("-")).toBeNull();
    expect(num("abc")).toBeNull();
  });
});

describe("isoDate", () => {
  it("Date, teks dd/mm/yyyy, dan yyyy-mm-dd", () => {
    expect(isoDate(new Date(Date.UTC(2026, 10, 20))).value).toBe("2026-11-20");
    expect(isoDate("05/03/2026").value).toBe("2026-03-05");
    expect(isoDate("2026-3-5").value).toBe("2026-03-05");
  });
  it("tahun di luar 2000-2100 tidak valid (mis. tanggal pengganti 1900)", () => {
    expect(isoDate(new Date(Date.UTC(1900, 1, 28)))).toEqual({ value: null, invalid: true });
    expect(isoDate(null)).toEqual({ value: null, invalid: false });
    expect(isoDate("kemarin")).toEqual({ value: null, invalid: true });
  });
});

describe("str", () => {
  it("merapikan spasi", () => {
    expect(str("  a   b ")).toBe("a b");
    expect(str("   ")).toBeNull();
    expect(str(null)).toBeNull();
  });
});
