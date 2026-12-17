import { describe, expect, it } from "vitest";
import { needsUpdateHint } from "./hints";

describe("needsUpdateHint", () => {
  it("memperingatkan bila berkas memuat tanggal tetapi opsi perbarui belum dicentang", () => {
    const h = needsUpdateHint({ mulaiTerbaca: 2529, targetTerbaca: 2520 }, false);
    expect(h).toContain("2529 tanggal mulai");
    expect(h).toContain("2520 tanggal target selesai");
    expect(h).toContain("Centang");
  });
  it("tidak ada petunjuk bila sudah dicentang atau berkas tanpa tanggal", () => {
    expect(needsUpdateHint({ mulaiTerbaca: 10, targetTerbaca: 10 }, true)).toBeNull();
    expect(needsUpdateHint({ mulaiTerbaca: 0, targetTerbaca: 0 }, false)).toBeNull();
    expect(needsUpdateHint({}, false)).toBeNull();
  });
});
