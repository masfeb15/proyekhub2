/** Model data laporan: satu struktur yang dirender menjadi pratinjau HTML, CSV, Excel, dan PDF. */

export type Fmt = "text" | "int" | "dec1" | "dec2" | "pct0" | "pct1" | "rupiah" | "date" | "poin";
export type CellValue = string | number | null;

export interface Column {
  key: string;
  label: string;
  fmt?: Fmt;
  align?: "left" | "right" | "center";
  /** lebar relatif (kira-kira jumlah karakter); bawaan mengikuti format */
  w?: number;
  /** hanya untuk Excel/CSV (disembunyikan di PDF agar tabel tetap terbaca) */
  excelOnly?: boolean;
}

export interface Section {
  id: string;
  heading: string;
  note?: string;
  columns: Column[];
  rows: Record<string, CellValue>[];
  totals?: Record<string, CellValue>;
  emptyText?: string;
}

export interface Kpi { label: string; value: string; tone?: "ok" | "warn" | "crit" }

export interface ChartPoint { label: string; target: number | null; aktual: number | null }

export interface ReportData {
  kode: string;
  judul: string;
  subjudul?: string;
  parameter: [string, string][];
  dibuat: string;      // teks, mis. "17 Des 2026 14.32 WIB"
  oleh: string;
  kpi?: Kpi[];
  chart?: { judul: string; points: ChartPoint[] };
  sections: Section[];
}

export const alignOf = (c: Column): "left" | "right" | "center" => c.align ?? (c.fmt && c.fmt !== "text" && c.fmt !== "date" ? "right" : "left");
export const widthOf = (c: Column): number =>
  c.w ?? ({ text: 18, int: 7, dec1: 8, dec2: 9, pct0: 7, pct1: 8, rupiah: 15, date: 11, poin: 9 } as const)[c.fmt ?? "text"];
