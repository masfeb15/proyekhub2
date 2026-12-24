import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import readXlsxFile from "read-excel-file/node";
import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";
import { fmtCell, safeFileName, stampWib } from "./format";
import { toPdf, winAnsi, MAX_PDF_ROWS } from "./pdf";
import { sample } from "@/test/report-sample";
import { toXlsx } from "./xlsx";

describe("format", () => {
  it("fmtCell: angka Indonesia, kosong menjadi tanda pisah", () => {
    expect(fmtCell(1234.5, "dec1")).toBe("1.234,5");
    expect(fmtCell(null, "rupiah")).toBe("—");
    expect(fmtCell(12.34, "pct1")).toBe("12,3%");
    expect(fmtCell("2026-12-17", "date")).toBe("17 Des 2026");
    expect(fmtCell(5, "int")).toBe("5");
  });
  it("stampWib memakai UTC+7; safeFileName aman", () => {
    expect(stampWib(new Date("2026-12-17T03:05:00Z"))).toBe("17 Des 2026 10.05 WIB");
    expect(safeFileName("Rekap per Wilayah — Des/2026")).toBe("rekap-per-wilayah-des-2026");
    expect(safeFileName("???")).toBe("laporan");
  });
});

describe("CSV", () => {
  it("BOM, judul kolom, angka mentah, kutip dan koma dilindungi, injeksi rumus dicegah", () => {
    const r = sample(5);
    r.sections[0].rows[1].nama = "=HYPERLINK(\"x\")";
    const { body } = toCsv(r);
    expect(body.charCodeAt(0)).toBe(0xfeff);
    const lines = body.slice(1).split("\r\n");
    expect(lines[0]).toBe("Kode,Nama proyek,Wilayah,Nilai kontrak,Aktual,Deviasi,Tgl target");
    expect(lines[1]).toContain("100000000");               // angka mentah, bukan "Rp 100.000.000"
    expect(body).toContain('"\'=HYPERLINK(""x"")"');         // apostrof + kutip digandakan
    expect(body).toContain('"RS ""Harapan, Kita""\nLantai 3"');
    expect(lines.filter(Boolean)).toHaveLength(6);          // judul + 5 baris, tanpa baris total
  });
  it("memilih bagian berdasarkan id, bawaan bagian pertama", () => {
    expect(toCsv(sample(2), "kosong").section.id).toBe("kosong");
    expect(toCsv(sample(2)).section.id).toBe("proyek");
  });
});

describe("Excel", () => {
  it("satu lembar per bagian + Ringkasan KPI; nilai, tanggal, dan total terbaca kembali", async () => {
    const buf = await toXlsx(sample(12));
    const dir = mkdtempSync(join(tmpdir(), "x-")); const f = join(dir, "a.xlsx"); writeFileSync(f, buf);
    const sheets = (await readXlsxFile(f)) as unknown as { sheet: string; data: unknown[][] }[];
    expect(sheets.map((s) => s.sheet)).toEqual(["Ringkasan", "Daftar proyek", "Bagian tanpa data"]);
    const kpi = sheets[0].data.find((r) => r[0] === "Critical");
    expect(kpi?.[1]).toBe("70");
    const t = sheets[1].data;
    const hi = t.findIndex((r) => r[0] === "Kode");
    expect(hi).toBeGreaterThan(2);
    expect(t[hi]).toEqual(["Kode", "Nama proyek", "Wilayah", "Nilai kontrak", "Aktual", "Deviasi", "Tgl target"]);
    expect(t[hi + 1][3]).toBe(100_000_000);
    expect(t[hi + 1][4]).toBeNull();                          // null tetap sel kosong, bukan 0
    expect(t[hi + 1][6]).toBeInstanceOf(Date);
    expect(t[hi + 4][1]).toBe('RS "Harapan, Kita"\nLantai 3');
    const total = t[hi + 13];
    expect(total[0]).toBe("Total");
    expect(total[3]).toBeCloseTo(Array.from({ length: 12 }, (_, i) => 100_000_000 + i * 1_234_567.5).reduce((a, b) => a + b, 0), 0);
    expect(sheets[2].data.flat()).toContain("Tidak ada baris.");
  });
  it("nama lembar aman dan unik (karakter terlarang, >31 karakter, kembar)", async () => {
    const r = sample(2);
    r.kpi = undefined;
    r.sections = [{ ...r.sections[0], heading: "Rekap: Wilayah/Area [2026] yang sangat panjang sekali" }, { ...r.sections[0], id: "b", heading: "Rekap: Wilayah/Area [2026] yang sangat panjang sekali" }];
    const dir = mkdtempSync(join(tmpdir(), "x-")); const f = join(dir, "b.xlsx"); writeFileSync(f, await toXlsx(r));
    const names = ((await readXlsxFile(f)) as unknown as { sheet: string }[]).map((s) => s.sheet);
    expect(new Set(names).size).toBe(2);
    expect(names.every((n) => n.length <= 31 && !/[\[\]:*?/\\]/.test(n))).toBe(true);
  });
});

const haveTools = spawnSync("pdftotext", ["-v"]).status !== null;
describe("PDF", () => {
  it("menghasilkan dokumen sah multi-halaman dengan kop, KPI, tabel, total, dan nomor halaman", async () => {
    const bytes = await toPdf(sample(90));
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThan(2);
    if (!haveTools) return;
    const dir = mkdtempSync(join(tmpdir(), "p-")); const f = join(dir, "a.pdf"); writeFileSync(f, bytes);
    const txt = execFileSync("pdftotext", ["-layout", f, "-"]).toString();
    expect(txt).toContain("PT Sandana");
    expect(txt).toContain("Laporan Uji >= Standar");           // ≥ diganti agar dapat dikodekan
    expect(txt).toContain("Parameter".slice(0, 0) + "Wilayah: Semua");
    expect(txt).toContain("Rp 184,7 M");
    expect(txt).toContain("Daftar proyek");
    expect(txt).toContain("Bagian tanpa data");
    expect(txt).toContain("Tidak ada baris.");
    expect(txt).toContain(`Halaman 1 dari ${doc.getPageCount()}`);
    expect(txt).toContain(`Halaman ${doc.getPageCount()} dari ${doc.getPageCount()}`);
    expect((txt.match(/Nama proyek/g) ?? []).length).toBeGreaterThan(2);   // judul kolom diulang di tiap halaman
    expect(txt).toMatch(/Total/);
  });
  it("tidak gagal untuk karakter di luar WinAnsi, baris baru, emoji, dan teks sangat panjang tanpa spasi", async () => {
    const r = sample(3);
    r.sections[0].rows[0].nama = "Proyek 🚀 çafé → ≥ ≤ “kutip” " + "X".repeat(300);
    r.judul = "Judul 日本語 dan —";
    const bytes = await toPdf(r);
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1);
  });
  it(`membatasi ${MAX_PDF_ROWS} baris per bagian dan memberi catatan`, async () => {
    const bytes = await toPdf(sample(MAX_PDF_ROWS + 50));
    if (!haveTools) return;
    const dir = mkdtempSync(join(tmpdir(), "p-")); const f = join(dir, "c.pdf"); writeFileSync(f, bytes);
    expect(execFileSync("pdftotext", ["-layout", f, "-"]).toString()).toContain(`Menampilkan ${MAX_PDF_ROWS} dari ${MAX_PDF_ROWS + 50} baris`);
  });
  it("winAnsi mengganti karakter tak didukung", async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont("Helvetica");
    expect(winAnsi("a−b ≥ c → d\ne", font)).toBe("a-b >= c -> d e");
    expect(winAnsi("🚀", font)).toBe("?");
  });
});
