import { describe, expect, it } from "vitest";
import { parseRab, suggestCategory } from "./rab";

const H = ["NO.", "J E N I S   P E K E R J A A N", "VOL.", "SAT.", "HARGA SATUAN\n(Rp)", "TOTAL HARGA\n(Rp)"];
const ok = (r: ReturnType<typeof parseRab>) => {
  if ("error" in r) throw new Error(r.error);
  return r;
};

describe("parseRab: format dengan judul bagian terpisah (gaya IGM)", () => {
  const t = [
    ["RENCANA ANGGARAN BIAYA"], H,
    ["I.", "PEKERJAAN PERSIAPAN", null, null, null, null],
    [null, "Direksi Keet", "1", "lot", "17568000", "17568000"],
    ["II.", "PEKERJAAN INSTALASI GAS SENTRAL", null, null, null, null],
    ["1", "Manifold Oksigen", "1", "unit", "73202000", "73202000"],
    [null, "Type : FMG-D", null, null, null, null],                      // spesifikasi
    [null, "Cylinder", "10", "bh", null, null],                           // rincian material tanpa harga
    ["2", "LANTAI 8", null, null, null, null],                             // judul kelompok
    [null, "Outlet O2", "4", "titik", "1.000.000", "4.000.000"],         // item di bawah kelompok
    ["b", "Pipa 3/4", "10", "m", "100000", "1000000"],
    ["3", "Testing", "1", "ls", "500000", "500000"],
    [null, "JUMLAH PEKERJAAN - KERJA KURANG", null, null, null, "96270000"],
  ];
  it("membaca bagian dan item berharga, mengabaikan rincian dan spesifikasi", () => {
    const r = ok(parseRab(t as never));
    expect(r.sections.map((s) => s.nomor)).toEqual(["I", "II"]);
    expect(r.items.map((i) => i.kode)).toEqual(["I.1", "II.1", "II.2", "II.3", "II.4"]);
    expect(r.ringkasan).toMatchObject({ jumlahItem: 5, totalNilai: 96270000 });
    expect(r.ringkasan.diabaikan.rincian).toBe(2);
  });
  it("menambahkan judul kelompok ke uraian item di bawahnya", () => {
    const r = ok(parseRab(t as never));
    expect(r.items[2].uraian).toBe("LANTAI 8 › Outlet O2");
    expect(r.items[3].uraian).toBe("LANTAI 8 › Pipa 3/4");
    expect(r.items[4].uraian).toBe("Testing");
  });
  it("memakai total di dokumen untuk pemeriksaan selisih", () => {
    const r = ok(parseRab(t as never));
    expect(r.ringkasan).toMatchObject({ totalDokumen: 96270000, selisihDokumen: 0 });
    expect(r.peringatan).toEqual([]);
  });
  it("menyarankan kategori dari nama bagian", () => {
    const r = ok(parseRab(t as never, { kategoriDefault: "plumbing" }));
    expect(r.sections.find((s) => s.nomor === "II")!.kategori).toBe("medical_gas");
    expect(r.sections.find((s) => s.nomor === "I")!.kategori).toBe("plumbing");   // tidak cocok -> bawaan proyek
  });
});

describe("parseRab: gaya template (judul bagian dalam satu sel, total kosong, subtotal, PPN)", () => {
  const t = [
    ["RAB"], ["No.", "Uraian Pekerjaan", "Satuan", "Volume", "Harga Satuan (Rp)", "Jumlah Harga (Rp)"],
    ["I.  PEKERJAAN PERSIAPAN", null, null, null, null, null],
    ["1", "Mobilisasi", "Ls", "1", "2500000", null],
    ["2", "Pengukuran", "Ls", "2", "1.500.000", null],
    ["SUB TOTAL I", null, null, null, null, "5500000"],
    ["II.  INSTALASI", null, null, null, null, null],
    ["1", "Pipa copper", "mtr", "20", "250000", "5000000"],
    ["2", "Konsultasi", "Ls", "1", "Digratiskan", null],
    ["3", "Item nol", "Ls", "1", "0", "0"],
    ["GRAND TOTAL", null, null, null, null, "10500000"],
    ["PPN 11%", null, null, null, null, "1155000"],
  ];
  it("menghitung total dari volume × harga bila kolom total kosong, melewati gratis/nol/subtotal/PPN", () => {
    const r = ok(parseRab(t as never));
    expect(r.sections.map((s) => s.nama)).toEqual(["PEKERJAAN PERSIAPAN", "INSTALASI"]);
    expect(r.items.map((i) => [i.kode, i.nilai])).toEqual([["I.1", 2500000], ["I.2", 3000000], ["II.1", 5000000]]);
    expect(r.ringkasan.diabaikan).toMatchObject({ gratis: 1 });
    expect(r.ringkasan.totalDokumen).toBe(10500000);
    expect(r.ringkasan.selisihDokumen).toBe(0);
  });
  it("selisih terhadap total dokumen diperingatkan", () => {
    const x = t.map((r) => (r[0] === "GRAND TOTAL" ? ["GRAND TOTAL", null, null, null, null, "12000000"] : r));
    const r = ok(parseRab(x as never));
    expect(r.ringkasan.selisihDokumen).toBe(-1500000);
    expect(r.peringatan[0]).toContain("berbeda");
  });
});

describe("parseRab: kasus tepi", () => {
  it("total dokumen dipertahankan walau berbeda sedikit dari volume × harga (pembulatan)", () => {
    const t = [H, ["I.", "PEKERJAAN", null, null, null, null], [null, "Wall panel", "79,5", "m2", "734300", "58374647"]];
    const r = ok(parseRab(t as never));
    expect(r.items[0]).toMatchObject({ volume: 79.5, harga_satuan: 734300, nilai: 58374647 });
  });
  it("item tanpa volume menjadi lump sum; tanpa harga satuan dihitung dari total", () => {
    const t = [H, ["I.", "PEKERJAAN", null, null, null, null], [null, "Biaya sertifikasi", null, null, null, "2500000"], [null, "Kabel", "5", "m", null, "1000000"]];
    const r = ok(parseRab(t as never));
    expect(r.items[0]).toMatchObject({ volume: 1, satuan: "Ls", harga_satuan: 2500000, nilai: 2500000 });
    expect(r.items[1]).toMatchObject({ volume: 5, harga_satuan: 200000, nilai: 1000000 });
  });
  it("item sebelum judul bagian masuk ke bagian bawaan; bagian kosong dibuang", () => {
    const t = [H, [null, "Item lepas", "1", "ls", "1000", "1000"], ["II.", "BAGIAN KOSONG", null, null, null, null]];
    const r = ok(parseRab(t as never));
    expect(r.sections.map((s) => s.nomor)).toEqual(["I"]);
    expect(r.items[0].kode).toBe("I.1");
  });
  it("nilai negatif diabaikan dengan peringatan", () => {
    const t = [H, ["I.", "P", null, null, null, null], [null, "Potongan", "1", "ls", "-500", "-500"], [null, "Normal", "1", "ls", "500", "500"]];
    const r = ok(parseRab(t as never));
    expect(r.items).toHaveLength(1);
    expect(r.ringkasan.diabaikan.negatif).toBe(1);
    expect(r.peringatan.some((p) => p.includes("negatif"))).toBe(true);
  });
  it("kode item unik dan berurutan per bagian", () => {
    const t = [H, ["I.", "A", null, null, null, null], [null, "x", "1", "ls", "1", "1"], [null, "y", "1", "ls", "1", "1"], ["II.", "B", null, null, null, null], [null, "z", "1", "ls", "1", "1"]];
    const r = ok(parseRab(t as never));
    expect(r.items.map((i) => i.kode)).toEqual(["I.1", "I.2", "II.1"]);
  });
  it("sheet tanpa judul/pekerjaan menghasilkan galat yang jelas", () => {
    expect("error" in parseRab([["a", "b"]] as never)).toBe(true);
    expect("error" in parseRab([H, ["I.", "Hanya judul", null, null, null, null]] as never)).toBe(true);
  });
});

describe("suggestCategory", () => {
  it("mengenali kata kunci umum", () => {
    expect(suggestCategory("Pekerjaan Tata Udara (AHU)", "other")).toBe("hvac");
    expect(suggestCategory("Instalasi Listrik & Panel", "other")).toBe("electrical");
    expect(suggestCategory("Fire Hydrant", "other")).toBe("fire_protection");
    expect(suggestCategory("Pekerjaan Lain", "plumbing")).toBe("plumbing");
  });
});
