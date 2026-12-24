import writeXlsxFile from "write-excel-file/node";
import { alignOf, widthOf, type CellValue, type Column, type ReportData, type Section } from "./types";

const NAVY = "#0F2A4A", LIGHT = "#E8EEF4";
const FORMAT: Record<string, string> = { int: "#,##0", dec1: "#,##0.0", dec2: "#,##0.00", pct0: '0"%"', pct1: '0.0"%"', rupiah: '"Rp" #,##0', poin: "+0.0;-0.0;0.0", date: "dd mmm yyyy" };

type Cell = Record<string, unknown> | null;

function cell(v: CellValue, c: Column, extra: Record<string, unknown> = {}): Cell {
  const align = alignOf(c);
  if (v === null || v === undefined || v === "") return { value: "", ...extra };
  if (typeof v === "number") return { value: v, type: Number, format: FORMAT[c.fmt ?? ""] ?? "General", align, ...extra };
  if (c.fmt === "date" && /^\d{4}-\d{2}-\d{2}/.test(v)) return { value: new Date(`${v.slice(0, 10)}T00:00:00Z`), type: Date, format: FORMAT.date, align, ...extra };
  return { value: v, type: String, align, wrap: true, ...extra };
}

function sheetName(heading: string, used: Set<string>): string {
  let n = heading.replace(/[\[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Sheet";
  let i = 2;
  while (used.has(n.toLowerCase())) n = `${n.slice(0, 28)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
}

function kop(report: ReportData, width: number): Cell[][] {
  const rows: Cell[][] = [
    [{ value: "PT Sandana — Project Controller", fontWeight: "bold", color: NAVY }],
    [{ value: report.judul, fontWeight: "bold", fontSize: 14, color: NAVY }],
  ];
  if (report.subjudul) rows.push([{ value: report.subjudul, color: "#475569" }]);
  if (report.parameter.length > 0) rows.push([{ value: "Parameter: " + report.parameter.map(([k, v]) => `${k} = ${v}`).join("; "), color: "#475569" }]);
  rows.push([{ value: `Dibuat ${report.dibuat} oleh ${report.oleh}`, color: "#64748B", fontSize: 9 }]);
  void width;
  return rows;
}

function table(section: Section, withHeading: boolean): { rows: Cell[][]; sticky: number } {
  const rows: Cell[][] = [];
  if (withHeading) rows.push([{ value: section.heading, fontWeight: "bold", fontSize: 12, color: NAVY }]);
  if (section.note) rows.push([{ value: section.note, color: "#64748B", fontSize: 9 }]);
  rows.push(section.columns.map((c) => ({ value: c.label, fontWeight: "bold", color: "#FFFFFF", backgroundColor: NAVY, align: alignOf(c) === "left" ? "left" : "center", wrap: true })));
  const sticky = rows.length;
  if (section.rows.length === 0) rows.push([{ value: section.emptyText ?? "Tidak ada data.", color: "#64748B" }]);
  for (const r of section.rows) rows.push(section.columns.map((c) => cell(r[c.key] ?? null, c)));
  if (section.totals) rows.push(section.columns.map((c, i) => cell(section.totals![c.key] ?? (i === 0 ? "Total" : null), c, { fontWeight: "bold", backgroundColor: LIGHT })));
  return { rows, sticky };
}

/** Excel (.xlsx): satu lembar per bagian, kop di atas tiap lembar, judul kolom beku, format angka dan tanggal asli. Lembar "Ringkasan" memuat KPI bila ada. */
export async function toXlsx(report: ReportData): Promise<Buffer> {
  const used = new Set<string>();
  const sheets: { sheet: string; data: Cell[][]; columns: { width: number }[]; stickyRowsCount: number }[] = [];

  if (report.kpi && report.kpi.length > 0) {
    const data: Cell[][] = [...kop(report, 2), []];
    data.push([{ value: "Indikator", fontWeight: "bold", color: "#FFFFFF", backgroundColor: NAVY }, { value: "Nilai", fontWeight: "bold", color: "#FFFFFF", backgroundColor: NAVY, align: "right" }]);
    const sticky = data.length;
    for (const k of report.kpi) data.push([{ value: k.label }, { value: k.value, fontWeight: "bold", align: "right" }]);
    sheets.push({ sheet: sheetName("Ringkasan", used), data, columns: [{ width: 36 }, { width: 28 }], stickyRowsCount: sticky });
  }
  for (const [i, s] of report.sections.entries()) {
    const head = kop(report, s.columns.length);
    const { rows, sticky } = table(s, report.sections.length > 1);
    const widths = s.columns.map((c) => ({ width: Math.min(60, Math.max(8, Math.round(widthOf(c) * 1.15))) }));
    sheets.push({ sheet: sheetName(s.heading, used), data: [...(i === 0 && !report.kpi ? head : head.slice(0, 2)), [], ...rows], columns: widths, stickyRowsCount: (i === 0 && !report.kpi ? head.length : 2) + 1 + sticky });
  }
  if (sheets.length === 0) sheets.push({ sheet: "Laporan", data: [...kop(report, 1)], columns: [{ width: 40 }], stickyRowsCount: 0 });
  return (await writeXlsxFile(sheets as never).toBuffer()) as Buffer;
}
