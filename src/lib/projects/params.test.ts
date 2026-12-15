import { describe, expect, it } from "vitest";
import { listHref, parseListParams, sanitizeSearch } from "./params";

describe("parseListParams", () => {
  it("memakai nilai bawaan", () => {
    const f = parseListParams({});
    expect(f).toMatchObject({ q: "", status: "aktif", sort: "tahun_desc", page: 1, wilayah: null, lengkapi: false });
  });
  it("menolak nilai tidak valid", () => {
    const f = parseListParams({ status: "hack", sort: "x; drop", page: "-3", wilayah: "abc", health: "red" });
    expect(f).toMatchObject({ status: "aktif", sort: "tahun_desc", page: 1, wilayah: null, health: null });
  });
  it("membaca filter valid", () => {
    const f = parseListParams({ q: " RSUD ", status: "completed", wilayah: "2", area: "5", pm: "7", health: "critical", lengkapi: "1", page: "3", sort: "nama_asc" });
    expect(f).toMatchObject({ q: "RSUD", status: "completed", wilayah: 2, area: 5, pm: 7, health: "critical", lengkapi: true, page: 3, sort: "nama_asc" });
  });
});

describe("sanitizeSearch", () => {
  it("membuang karakter berbahaya untuk filter PostgREST", () => {
    expect(sanitizeSearch("a,b)(c*d%e")).toBe("a b c d e");
    expect(sanitizeSearch("  RS   Siloam ")).toBe("RS Siloam");
  });
});

describe("listHref", () => {
  it("hanya memuat parameter non-bawaan", () => {
    expect(listHref("/proyek", parseListParams({}))).toBe("/proyek");
    const f = parseListParams({ q: "rs", status: "semua", page: "2" });
    expect(listHref("/proyek", f)).toBe("/proyek?q=rs&status=semua&page=2");
    expect(listHref("/proyek", f, { page: 1 })).toBe("/proyek?q=rs&status=semua");
  });

  it("filter laporan: hanya 'ada' atau 'belum' yang diterima dan ikut tautan", () => {
    expect(parseListParams({ lapor: "ada" }).lapor).toBe("ada");
    expect(parseListParams({ lapor: "belum" }).lapor).toBe("belum");
    expect(parseListParams({ lapor: "x" }).lapor).toBeNull();
    expect(listHref("/proyek", parseListParams({ lapor: "belum", health: "on_track" }))).toBe("/proyek?health=on_track&lapor=belum");
  });
});
