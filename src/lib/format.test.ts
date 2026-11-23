import { describe, expect, it } from "vitest";
import { persen, poin, rupiah, rupiahRingkas, tanggal } from "./format";

describe("format", () => {
  it("rupiah", () => {
    expect(rupiah(1250000000)).toBe("Rp 1.250.000.000");
    expect(rupiah(null)).toBe("—");
    expect(rupiah("5000")).toBe("Rp 5.000");
  });
  it("rupiah ringkas", () => {
    expect(rupiahRingkas(18_400_000_000)).toBe("Rp 18,4 M");
    expect(rupiahRingkas(1_715_000_000_000)).toBe("Rp 1,7 T");
    expect(rupiahRingkas(350_000_000)).toBe("Rp 350 jt");
    expect(rupiahRingkas(950_000)).toBe("Rp 950.000");
  });
  it("persen dan poin", () => {
    expect(persen(55.44)).toBe("55,4%");
    expect(persen(null)).toBe("—");
    expect(poin(-5.64)).toBe("−5,6 poin");
    expect(poin(2)).toBe("+2,0 poin");
    expect(poin(0)).toBe("0,0 poin");
  });
  it("tanggal", () => {
    expect(tanggal("2026-11-20")).toBe("20 Nov 2026");
    expect(tanggal("2026-03-05T00:00:00Z")).toBe("5 Mar 2026");
    expect(tanggal(null)).toBe("—");
    expect(tanggal("bukan tanggal")).toBe("—");
  });
});
