/** Pembantu membaca nilai sel Excel (teks, angka, tanggal) secara toleran. */

export type Cell = string | number | boolean | Date | null | undefined;

export function str(v: Cell): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).replace(/\s+/g, " ").trim();
  return s === "" ? null : s;
}

/** Angka dari sel. Menerima angka asli, atau teks seperti "1.234.567", "1,234,567", "73202000", "Rp 5.000". */
export function num(v: Cell): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v instanceof Date || typeof v === "boolean") return null;
  let s = String(v).replace(/rp\.?/gi, "").replace(/\s/g, "");
  if (s === "" || s === "-") return null;
  const neg = /^\(.*\)$/.test(s) || s.startsWith("-");
  s = s.replace(/[()\-]/g, "");
  const hasDot = s.includes(".");
  const hasComma = s.includes(",");
  if (hasDot && hasComma) {
    // pemisah desimal = yang muncul terakhir
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (hasComma) {
    s = /,\d{1,2}$/.test(s) && (s.match(/,/g) ?? []).length === 1 ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if (hasDot) {
    // "1.234.567" (ribuan) vs "12.5" (desimal)
    if ((s.match(/\./g) ?? []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

/** Tanggal ISO (yyyy-mm-dd) dari Date, "dd/mm/yyyy", atau "yyyy-mm-dd". Tahun di luar 2000-2100 dianggap tidak valid. */
export function isoDate(v: Cell): { value: string | null; invalid: boolean } {
  if (v === null || v === undefined || v === "") return { value: null, invalid: false };
  let y: number, m: number, d: number;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return { value: null, invalid: true };
    y = v.getUTCFullYear(); m = v.getUTCMonth() + 1; d = v.getUTCDate();
  } else {
    const s = String(v).trim();
    let mt = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (mt) { y = +mt[1]; m = +mt[2]; d = +mt[3]; }
    else if ((mt = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/))) { d = +mt[1]; m = +mt[2]; y = +mt[3]; }
    else return { value: null, invalid: true };
  }
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return { value: null, invalid: true };
  return { value: `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, invalid: false };
}

export function normHeader(v: Cell): string {
  return (str(v) ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Cari baris header (dalam 25 baris pertama) yang memuat semua kata kunci; kembalikan indeks dan peta kolom. */
export function findHeader(table: Cell[][], required: string[]): { index: number; cols: Record<string, number> } | null {
  for (let i = 0; i < Math.min(table.length, 25); i++) {
    const cols: Record<string, number> = {};
    table[i].forEach((c, j) => {
      const h = normHeader(c);
      if (h && !(h in cols)) cols[h] = j;
    });
    if (required.every((r) => r in cols)) return { index: i, cols };
  }
  return null;
}
