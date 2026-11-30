/** Logika murni untuk formulir progres mingguan: pratinjau total, validasi, dan bentuk kiriman ke database. */

export interface RabItemLite {
  item_key: string;
  kode: string;
  uraian: string;
  bobot: number;          // persen (0-100) terhadap total RAB aktif
  section_id: number;
  /** persen pada laporan minggu sebelumnya (atau dasar: laporan minggu ini yang sudah ada) */
  dasar: number;
}

export interface Change {
  percent: number;
  catatan?: string;
}
export type Changes = Record<string, Change>; // kunci = item_key

export const clampPercent = (n: number) => Math.min(100, Math.max(0, Math.round(n * 100) / 100));

/** Persen yang berlaku untuk item: perubahan pengguna atau nilai dasar. */
export function effectivePercent(item: RabItemLite, changes: Changes): number {
  return changes[item.item_key]?.percent ?? item.dasar;
}

/** Progres proyek (0-100) = Σ bobot × persen / 100 (pratinjau; hasil resmi dihitung database). */
export function totalProgress(items: RabItemLite[], changes: Changes): number {
  let t = 0;
  for (const it of items) t += (it.bobot * effectivePercent(it, changes)) / 100;
  return Math.round(t * 10000) / 10000;
}

/** Hanya perubahan yang benar-benar berbeda dari nilai dasar yang dihitung sebagai perubahan. */
export function realChanges(items: RabItemLite[], changes: Changes): Changes {
  const out: Changes = {};
  for (const it of items) {
    const c = changes[it.item_key];
    if (!c) continue;
    const noteOnly = (c.catatan ?? "").trim() !== "";
    if (c.percent !== it.dasar || noteOnly) out[it.item_key] = { percent: c.percent, catatan: c.catatan?.trim() || undefined };
  }
  return out;
}

export interface ValidationIssue { item_key: string; kode: string; pesan: string }

/** Aturan yang juga ditegakkan database: 0-100, dan persen turun wajib disertai catatan pada item itu. */
export function validateChanges(items: RabItemLite[], changes: Changes): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const it of items) {
    const c = changes[it.item_key];
    if (!c) continue;
    if (!Number.isFinite(c.percent) || c.percent < 0 || c.percent > 100) {
      issues.push({ item_key: it.item_key, kode: it.kode, pesan: "Persen harus antara 0 dan 100." });
    } else if (c.percent < it.dasar && !(c.catatan ?? "").trim()) {
      issues.push({ item_key: it.item_key, kode: it.kode, pesan: `Persen turun dari ${it.dasar}% — isi catatan alasannya.` });
    }
  }
  return issues;
}

/** Bentuk p_items untuk fn_submit_progress_report. */
export function toSubmitItems(items: RabItemLite[], changes: Changes): { item_key: string; percent: number; catatan?: string }[] {
  const real = realChanges(items, changes);
  return Object.entries(real).map(([item_key, c]) => ({ item_key, percent: c.percent, ...(c.catatan ? { catatan: c.catatan } : {}) }));
}

/** Atur semua item pada satu bagian ke persen tertentu (tidak menurunkan item yang sudah lebih tinggi, kecuali diminta). */
export function setSection(items: RabItemLite[], changes: Changes, sectionId: number, percent: number, opts: { allowLower?: boolean } = {}): Changes {
  const next: Changes = { ...changes };
  for (const it of items) {
    if (it.section_id !== sectionId) continue;
    const cur = effectivePercent(it, changes);
    if (!opts.allowLower && percent < cur) continue;
    next[it.item_key] = { ...next[it.item_key], percent: clampPercent(percent) };
  }
  return next;
}
