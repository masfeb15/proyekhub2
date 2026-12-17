import { describe, expect, it } from "vitest";
import { parseProjectDatabase } from "./projects";
import { parseProgressLog } from "./progress-log";

const H = ["Proyek", "Pekerjaan", "Kode", "SPI", "Tahun", "Area", "Wilayah", "Jenis", "Kategori", "Status", "Progress (%)", "TGL BA / BAST", "Nilai Kontrak", "PIC Teknik"];
const d = (y: number, m: number, day: number) => new Date(Date.UTC(y, m - 1, day));

describe("parseProjectDatabase", () => {
  it("memetakan kolom, status, dan membersihkan nilai", () => {
    const t = [
      ["Judul laporan"], H,
      ["RS A", null, "100", "001/SPI", 2025, "jateng 1", "barat", "igm", "proyek", "progress", 40, null, 1000000, "Budi"],
      ["RS B", "R ICU", 200, "002/SPI", 2024, "Sumatra 1", "TIMUR", "IGM", "PROYEK", "finish", 100, d(1900, 2, 28), "2.500.000", null],
      [null, null, null, null, null, null, null, null, null, null, null, null, 9999, null],
    ];
    const r = parseProjectDatabase(t as never);
    if ("error" in r) throw new Error(r.error);
    expect(r.rows).toHaveLength(2);
    expect(r.ringkasan).toMatchObject({ diimpor: 2, dilewati: 1, perStatus: { PROGRESS: 1, FINISH: 1 }, tanggalTidakValid: 1, tanpaTanggalAktif: 1 });
    expect(r.rows[0]).toMatchObject({ kode: "100", wilayah: "BARAT", area: "JATENG 1", jenis: "IGM", status_legacy: "PROGRESS", nilai_kontrak: 1000000, pic_teknik: "Budi", tgl_bast: null });
    expect(r.rows[1]).toMatchObject({ kode: "200", nilai_kontrak: 2500000, tgl_bast: null, nama_pekerjaan: "R ICU" });
  });
  it("kode kosong mendapat kunci sidik jari dan kode ganda diberi akhiran", () => {
    const t = [H,
      ["RS A", null, null, "001/SPI", 2025, null, null, "IGM", "PROYEK", "FINISH", 100, null, 5, null],
      ["RS A", null, null, "001/SPI", 2025, null, null, "IGM", "PROYEK", "FINISH", 100, null, 5, null],
      ["RS C", null, "300", "003/SPI", 2025, null, null, "IGM", "PROYEK", "FINISH", 100, null, 5, null],
      ["RS C2", null, "300", "004/SPI", 2025, null, null, "IGM", "PROYEK", "FINISH", 100, null, 5, null],
    ];
    const r = parseProjectDatabase(t as never);
    if ("error" in r) throw new Error(r.error);
    expect(r.ringkasan).toMatchObject({ tanpaKode: 2, kodeGanda: 1 });
    expect(new Set(r.rows.map((x) => x.import_key)).size).toBe(4);
    expect(r.rows[2].kode).toBe("300");
    expect(r.rows[3].kode).toBe("300-2");
    expect(r.rows[0].kode).toBeNull();
  });
  it("kolom tanggal mulai/target opsional dibaca bila ada", () => {
    const t = [[...H, "Tgl Mulai", "Target Selesai"],
      ["RS A", null, "1", null, 2026, null, null, "IGM", "PROYEK", "PROGRESS", 10, null, 5, null, "2026-10-01", "01/12/2026"]];
    const r = parseProjectDatabase(t as never);
    if ("error" in r) throw new Error(r.error);
    expect(r.rows[0]).toMatchObject({ tgl_mulai: "2026-10-01", target_selesai: "2026-12-01" });
    expect(r.ringkasan).toMatchObject({ punyaTanggalMulaiTarget: true, tanpaTanggalAktif: 0 });
  });
  it("melapor bila judul kolom tidak ditemukan", () => {
    expect("error" in parseProjectDatabase([["a", "b"]] as never)).toBe(true);
  });
});

describe("parseProgressLog", () => {
  it("membaca log, kunci unik walau baris kembar", () => {
    const t = [["Tanggal", "Kode", "Proyek", "% Sebelum", "% Baru", "Δ %", "Tagihan", "Retensi", "No. Invoice", "Keterangan"],
      [d(2025, 3, 1), 100, "RS A", 0, 30, 30, 1000, 0, "INV-1", "TERMIN I"],
      [d(2025, 3, 1), 100, "RS A", 0, 30, 30, 1000, 0, "INV-1", "TERMIN I"],
      [null, 101, "RS B", 0, 0, 0, 500, 0, null, null]];
    const r = parseProgressLog(t as never);
    if ("error" in r) throw new Error(r.error);
    expect(r.rows).toHaveLength(3);
    expect(new Set(r.rows.map((x) => x.import_key)).size).toBe(3);
    expect(r.ringkasan).toMatchObject({ proyekUnik: 2, tanpaTanggal: 1, tahunTerawal: 2025, tahunTerbaru: 2025 });
    expect(r.rows[0]).toMatchObject({ kode: "100", tanggal: "2025-03-01", pct_sebelum: 0, pct_baru: 30, tagihan: 1000, no_invoice: "INV-1" });
  });
});

describe("parseProjectDatabase: kolom tanggal proyek", () => {
  const base = (hdr: string[], vals: unknown[]) => [["Proyek", "Kode", "Status", "TGL BA / BAST", ...hdr], ["RS X", "900", "PROGRESS", null, ...vals]];
  const run = (t: unknown[][]) => { const r = parseProjectDatabase(t as never); if ("error" in r) throw new Error(r.error); return r; };

  it('mengenali "Tgl Mulai" dan "Tgl Target Selesai" (format file Sandana) sebagai tanggal sungguhan', () => {
    const r = run(base(["Tgl Mulai", "Tgl Target Selesai"], [d(2026, 11, 19), d(2027, 1, 19)]));
    expect(r.rows[0]).toMatchObject({ tgl_mulai: "2026-11-19", target_selesai: "2027-01-19" });
    expect(r.ringkasan).toMatchObject({ punyaTanggalMulaiTarget: true, tanpaTanggalAktif: 0, tanggalBertentangan: 0 });
  });
  it("mengenali variasi judul lain (Target Selesai, Tanggal Selesai, Tanggal Mulai)", () => {
    for (const [m, t] of [["Mulai", "Target Selesai"], ["Tanggal Mulai", "Tanggal Selesai"], ["Tgl. Mulai", "Tgl. Target"]]) {
      const r = run(base([m, t], [d(2026, 1, 5), d(2026, 3, 5)]));
      expect(r.rows[0], `${m}/${t}`).toMatchObject({ tgl_mulai: "2026-01-05", target_selesai: "2026-03-05" });
    }
  });
  it("sel kosong atau tanggal di luar rentang dikosongkan; proyek aktif tanpa tanggal dihitung", () => {
    const r = run(base(["Tgl Mulai", "Tgl Target Selesai"], [null, d(1900, 1, 1)]));
    expect(r.rows[0]).toMatchObject({ tgl_mulai: null, target_selesai: null });
    expect(r.ringkasan).toMatchObject({ tanpaTanggalAktif: 1, tanggalTidakValid: 1 });
  });
  it("target selesai lebih awal dari mulai: target dikosongkan, baris tetap diimpor, ada peringatan", () => {
    const r = run(base(["Tgl Mulai", "Tgl Target Selesai"], [d(2026, 12, 10), d(2026, 12, 1)]));
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ tgl_mulai: "2026-12-10", target_selesai: null });
    expect(r.ringkasan.tanggalBertentangan).toBe(1);
    expect(r.peringatan.join(" ")).toContain("saling bertentangan");
  });
  it("BAST lebih awal dari mulai: BAST dikosongkan (bukan menggagalkan baris)", () => {
    const t = [["Proyek", "Kode", "Status", "TGL BA / BAST", "Tgl Mulai", "Tgl Target Selesai"], ["RS Y", "901", "PROGRESS", d(2026, 11, 24), d(2026, 12, 10), d(2027, 2, 1)]];
    const r = run(t);
    expect(r.rows[0]).toMatchObject({ tgl_mulai: "2026-12-10", target_selesai: "2027-02-01", tgl_bast: null });
    expect(r.ringkasan.tanggalBertentangan).toBe(1);
  });
  it("tanpa kolom tanggal proyek: punyaTanggalMulaiTarget false", () => {
    expect(run(base([], [])).ringkasan.punyaTanggalMulaiTarget).toBe(false);
  });

  it("ringkasan menghitung tanggal yang terbaca dan memperingatkan kolom bertanggal yang tidak dikenali", () => {
    const t = [["Proyek", "Kode", "Status", "Tgl Mulai", "Tgl Target Selesai", "Rencana Serah Terima"], ["A", "1", "PROGRESS", d(2026, 1, 1), d(2026, 6, 1), d(2026, 7, 1)], ["B", "2", "FINISH", null, null, null]];
    const r = run(t);
    expect(r.ringkasan).toMatchObject({ mulaiTerbaca: 1, targetTerbaca: 1 });
    expect(r.peringatan.join(" ")).toContain('"Rencana Serah Terima"');
    expect(run(base(["Tgl Mulai", "Tgl Target Selesai"], [d(2026, 1, 1), d(2026, 2, 1)])).peringatan.join(" ")).not.toContain("tidak dikenali");
  });
  it('kolom "Delay (hari)" dan "Progress" tidak dianggap kolom tanggal', () => {
    const t = [["Proyek", "Kode", "Status", "Delay (hari)", "Progress (%)"], ["A", "1", "PROGRESS", 10, 50]];
    expect(run(t).peringatan.join(" ")).not.toContain("tidak dikenali");
  });
});
