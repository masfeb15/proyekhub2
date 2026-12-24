import type { ReportData } from "@/lib/reports/types";

/** Data laporan contoh untuk pengujian dan pemeriksaan visual. */
export function sample(n = 60): ReportData {
  const rows = Array.from({ length: n }, (_, i) => ({
    kode: `1148${String(1000 + i)}`, nama: i === 3 ? 'RS "Harapan, Kita"\nLantai 3' : `RS CONTOH ${i} - IGM`, wilayah: i % 2 ? "BARAT" : "TIMUR",
    nilai: 100_000_000 + i * 1_234_567.5, aktual: i % 7 === 0 ? null : (i * 1.7) % 100, deviasi: i % 3 === 0 ? -(i % 40) - 0.5 : (i % 5), tgl: `2026-1${i % 3}-0${(i % 8) + 1}`,
  }));
  return {
    kode: "uji", judul: "Laporan Uji ≥ Standar", subjudul: "Periode Des 2026", parameter: [["Wilayah", "Semua"], ["Status", "Aktif"]], dibuat: "17 Des 2026 10.00 WIB", oleh: "Admin Uji",
    kpi: [{ label: "Proyek aktif", value: "191" }, { label: "Critical", value: "70", tone: "crit" }, { label: "Nilai kontrak", value: "Rp 184,7 M" }, { label: "Target", value: "79,8%" }, { label: "Aktual", value: "—", tone: "warn" }, { label: "On Track", value: "0", tone: "ok" }],
    chart: { judul: "Kurva S portofolio", points: Array.from({ length: 20 }, (_, i) => ({ label: `${i + 1} Des`, target: i * 5, aktual: i < 12 ? i * 3.5 : null })) },
    sections: [
      { id: "proyek", heading: "Daftar proyek", note: "Catatan bagian: nilai sebelum PPN.", columns: [
        { key: "kode", label: "Kode" }, { key: "nama", label: "Nama proyek", w: 34 }, { key: "wilayah", label: "Wilayah" }, { key: "nilai", label: "Nilai kontrak", fmt: "rupiah" },
        { key: "aktual", label: "Aktual", fmt: "pct1" }, { key: "deviasi", label: "Deviasi", fmt: "poin" }, { key: "tgl", label: "Tgl target", fmt: "date" }], rows,
        totals: { kode: "Total", nilai: rows.reduce((a, r) => a + r.nilai, 0) } },
      { id: "kosong", heading: "Bagian tanpa data", columns: [{ key: "x", label: "X" }], rows: [], emptyText: "Tidak ada baris." },
    ],
  };
}
