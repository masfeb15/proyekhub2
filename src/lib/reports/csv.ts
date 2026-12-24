import type { CellValue, ReportData, Section } from "./types";

const BOM = "\uFEFF";

function esc(v: CellValue): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : String(v);
  // Cegah injeksi rumus saat dibuka di spreadsheet: sel teks yang diawali = + - @ diberi apostrof
  const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV (UTF-8 dengan BOM agar Excel membaca benar). Angka mentah bertitik desimal; tanggal ISO. Baris total tidak disertakan. */
export function toCsv(report: ReportData, sectionId?: string): { body: string; section: Section } {
  const section = report.sections.find((s) => s.id === sectionId) ?? report.sections[0];
  if (!section) throw new Error("Laporan tidak memiliki bagian untuk diekspor");
  const lines = [section.columns.map((c) => esc(c.label)).join(",")];
  for (const r of section.rows) lines.push(section.columns.map((c) => esc(r[c.key] ?? null)).join(","));
  return { body: BOM + lines.join("\r\n") + "\r\n", section };
}
