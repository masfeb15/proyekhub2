import { addDays } from "@/lib/catat/week";

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export const shortWeek = (iso: string) => `${Number(iso.slice(8, 10))} ${BULAN[Number(iso.slice(5, 7)) - 1]}`;
export const monthLabel = (iso: string) => `${BULAN[Number(iso.slice(5, 7)) - 1]} ${iso.slice(2, 4)}`;

export interface CurvePoint { minggu: string; label: string; target: number | null; aktual: number | null }

/** Menggabungkan target mingguan dan laporan aktual (per minggu) menjadi satu deret untuk Kurva S. */
export function mergeSCurve(targets: { tanggal_minggu: string; target_kumulatif: number }[], reports: { tanggal_minggu: string; aktual_kumulatif: number }[]): CurvePoint[] {
  const weeks = new Set<string>([...targets.map((t) => t.tanggal_minggu), ...reports.map((r) => r.tanggal_minggu)]);
  const t = new Map(targets.map((x) => [x.tanggal_minggu, Number(x.target_kumulatif)]));
  const a = new Map(reports.map((x) => [x.tanggal_minggu, Number(x.aktual_kumulatif)]));
  return [...weeks].sort().map((w) => ({ minggu: w, label: shortWeek(w), target: t.get(w) ?? null, aktual: a.get(w) ?? null }));
}

/** Titik awal 0% satu minggu sebelum data pertama agar kurva dimulai dari nol. */
export function withOrigin(points: CurvePoint[]): CurvePoint[] {
  if (points.length === 0) return points;
  const first = points[0].minggu;
  return [{ minggu: addDays(first, -7), label: shortWeek(addDays(first, -7)), target: 0, aktual: 0 }, ...points];
}

export interface MonthPoint { bulan: string; label: string; target: number | null; aktual: number | null }

/** Progres bulanan portofolio: nilai pada minggu terakhir yang memiliki data di tiap bulan. */
export function monthlyFromSeries(series: { minggu: string; target: number | null; aktual: number | null }[]): MonthPoint[] {
  const byMonth = new Map<string, { minggu: string; target: number | null; aktual: number | null }>();
  for (const p of series) {
    if (p.target === null && p.aktual === null) continue;
    const key = p.minggu.slice(0, 7);
    const cur = byMonth.get(key);
    if (!cur || p.minggu > cur.minggu) byMonth.set(key, p);
  }
  return [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, p]) => ({ bulan: k, label: monthLabel(`${k}-01`), target: p.target, aktual: p.aktual }));
}
