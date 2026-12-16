/** Perhitungan tata letak Gantt (murni, tanpa DOM) untuk digambar sebagai SVG. */

export type ActStatus = "selesai" | "terlambat" | "berpotensi_terlambat" | "berjalan" | "belum_mulai";
export type MsStatus = "tercapai" | "terlambat" | "akan_datang";

export interface GAct { id: number; nama: string; urutan: number; rencana_mulai: string; rencana_selesai: string; aktual_mulai: string | null; aktual_selesai: string | null; persen_selesai: number; status: ActStatus }
export interface GMs { id: number; nama: string; tanggal: string; tercapai: boolean; status: MsStatus }

export interface GanttRow { id: number; y: number; label: string; plan: { x: number; w: number }; done: { x: number; w: number }; actual: { x: number; w: number } | null; status: ActStatus; persen: number }
export interface GanttLayout {
  rangeStart: string; rangeEnd: string; days: number; pxPerDay: number;
  labelW: number; width: number; height: number; headerH: number; rowH: number; msH: number;
  months: { x: number; label: string }[];
  today: number | null;
  rows: GanttRow[];
  milestones: { id: number; x: number; y: number; label: string; status: MsStatus }[];
}

const DAY = 86400000;
const t = (s: string) => Date.parse(`${s}T00:00:00Z`);
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export const dayIndex = (from: string, d: string) => Math.round((t(d) - t(from)) / DAY);
const addDays = (s: string, n: number) => new Date(t(s) + n * DAY).toISOString().slice(0, 10);
export const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, Math.max(1, n - 1)).trimEnd()}…`);

export function layoutGantt(acts: GAct[], mss: GMs[], today: string, opts: { labelW?: number; rowH?: number; targetWidth?: number } = {}): GanttLayout | null {
  if (acts.length === 0 && mss.length === 0) return null;
  const labelW = opts.labelW ?? 150, rowH = opts.rowH ?? 34, targetWidth = opts.targetWidth ?? 900, headerH = 26, msH = mss.length > 0 ? 30 : 0;

  const dates: string[] = [today];
  for (const a of acts) dates.push(a.rencana_mulai, a.rencana_selesai, ...(a.aktual_mulai ? [a.aktual_mulai] : []), ...(a.aktual_selesai ? [a.aktual_selesai] : []));
  for (const m of mss) dates.push(m.tanggal);
  const min = dates.reduce((a, b) => (a < b ? a : b)), max = dates.reduce((a, b) => (a > b ? a : b));
  const rangeStart = addDays(min, -3), rangeEnd = addDays(max, 3);
  const days = dayIndex(rangeStart, rangeEnd) + 1;
  const pxPerDay = Math.min(16, Math.max(2, targetWidth / days));
  const X = (d: string) => labelW + dayIndex(rangeStart, d) * pxPerDay;
  const W = (a: string, b: string) => (dayIndex(a, b) + 1) * pxPerDay;       // inklusif

  const months: { x: number; label: string }[] = [];
  for (let d = rangeStart; d <= rangeEnd; d = addDays(d, 1)) {
    if (d.endsWith("-01")) months.push({ x: X(d), label: `${BULAN[Number(d.slice(5, 7)) - 1]} ${d.slice(2, 4)}` });
  }
  const sorted = [...acts].sort((a, b) => a.urutan - b.urutan || a.rencana_mulai.localeCompare(b.rencana_mulai) || a.id - b.id);
  const rows: GanttRow[] = sorted.map((a, i) => {
    const plan = { x: X(a.rencana_mulai), w: W(a.rencana_mulai, a.rencana_selesai) };
    const end = a.aktual_selesai ?? (today >= (a.aktual_mulai ?? today) ? today : a.aktual_mulai!);
    return {
      id: a.id, y: headerH + msH + i * rowH, label: a.nama, plan,
      done: { x: plan.x, w: (plan.w * Math.min(100, Math.max(0, a.persen_selesai))) / 100 },
      actual: a.aktual_mulai ? { x: X(a.aktual_mulai), w: W(a.aktual_mulai, end) } : null,
      status: a.status, persen: a.persen_selesai,
    };
  });
  const milestones = [...mss].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.id - b.id).map((m) => ({ id: m.id, x: X(m.tanggal) + pxPerDay / 2, y: headerH + msH / 2, label: m.nama, status: m.status }));
  return {
    rangeStart, rangeEnd, days, pxPerDay, labelW, width: labelW + days * pxPerDay + 8, height: headerH + msH + rows.length * rowH + 8, headerH, rowH, msH,
    months, today: X(today) + pxPerDay / 2, rows, milestones,
  };
}
