import { describe, expect, it } from "vitest";
import { clampPercent, realChanges, setSection, toSubmitItems, totalProgress, validateChanges, type RabItemLite } from "./progress";

const items: RabItemLite[] = [
  { item_key: "a", kode: "I.1", uraian: "A", bobot: 40, section_id: 1, dasar: 50 },
  { item_key: "b", kode: "I.2", uraian: "B", bobot: 60, section_id: 1, dasar: 10 },
  { item_key: "c", kode: "II.1", uraian: "C", bobot: 0, section_id: 2, dasar: 0 },
];

describe("progres", () => {
  it("total = Σ bobot × persen (sama dengan contoh uji database: 26 → 30)", () => {
    expect(totalProgress(items, {})).toBe(26);
    expect(totalProgress(items, { a: { percent: 60 } })).toBe(30);
  });
  it("hanya perubahan nyata yang dikirim; catatan saja juga dihitung", () => {
    const ch = { a: { percent: 50 }, b: { percent: 20 }, c: { percent: 0, catatan: "belum mulai" } };
    expect(Object.keys(realChanges(items, ch)).sort()).toEqual(["b", "c"]);
    expect(toSubmitItems(items, ch)).toEqual([{ item_key: "b", percent: 20 }, { item_key: "c", percent: 0, catatan: "belum mulai" }]);
  });
  it("validasi: rentang dan penurunan wajib catatan", () => {
    expect(validateChanges(items, { a: { percent: 120 } })[0].pesan).toContain("0 dan 100");
    expect(validateChanges(items, { a: { percent: 40 } })[0].pesan).toContain("catatan");
    expect(validateChanges(items, { a: { percent: 40, catatan: "koreksi opname" } })).toEqual([]);
    expect(validateChanges(items, { a: { percent: 70 } })).toEqual([]);
  });
  it("setSection menaikkan seluruh bagian tanpa menurunkan yang sudah lebih tinggi", () => {
    const ch = setSection(items, {}, 1, 30);
    expect(ch.a).toBeUndefined();             // a sudah 50 (> 30), tidak diturunkan
    expect(ch.b.percent).toBe(30);
    expect(setSection(items, {}, 1, 30, { allowLower: true }).a.percent).toBe(30);
  });
  it("clampPercent", () => {
    expect(clampPercent(120)).toBe(100);
    expect(clampPercent(-3)).toBe(0);
    expect(clampPercent(33.333)).toBe(33.33);
  });
});
