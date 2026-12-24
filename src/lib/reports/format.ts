import { persen, poin, rupiah, tanggal } from "@/lib/format";
import type { CellValue, Fmt } from "./types";

const nf = (d: number) => new Intl.NumberFormat("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
const NF0 = nf(0), NF1 = nf(1), NF2 = nf(2);

/** Teks tampilan (HTML/PDF) untuk satu sel. Nilai kosong menjadi tanda pisah. */
export function fmtCell(v: CellValue, fmt: Fmt = "text"): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "string") return fmt === "date" ? tanggal(v) : v;
  switch (fmt) {
    case "int": return NF0.format(v);
    case "dec1": return NF1.format(v);
    case "dec2": return NF2.format(v);
    case "pct0": return persen(v, 0);
    case "pct1": return persen(v, 1);
    case "rupiah": return rupiah(v);
    case "poin": return poin(v);
    default: return String(v);
  }
}

/** Zona waktu WIB (UTC+7) untuk keterangan "dibuat". */
export function stampWib(now: Date = new Date()): string {
  const w = new Date(now.getTime() + 7 * 3600 * 1000);
  const bln = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"][w.getUTCMonth()];
  const p = (n: number) => String(n).padStart(2, "0");
  return `${w.getUTCDate()} ${bln} ${w.getUTCFullYear()} ${p(w.getUTCHours())}.${p(w.getUTCMinutes())} WIB`;
}

/** Nama berkas aman: huruf kecil, tanpa spasi/tanda khusus. */
export function safeFileName(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "laporan";
}
