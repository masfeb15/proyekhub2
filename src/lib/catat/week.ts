/** Minggu pelaporan diidentifikasi dengan tanggal SENIN awal minggu (format yyyy-mm-dd), selaras dengan database. */

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

function parse(isoDate: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) throw new Error(`Tanggal tidak valid: ${isoDate}`);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
}

/** Senin pada minggu yang memuat tanggal tersebut. */
export function mondayOf(isoDate: string): string {
  const d = parse(isoDate);
  const dow = d.getUTCDay() === 0 ? 7 : d.getUTCDay(); // 1=Senin ... 7=Minggu
  d.setUTCDate(d.getUTCDate() - (dow - 1));
  return iso(d);
}

export function addDays(isoDate: string, n: number): string {
  const d = parse(isoDate);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

export function todayIso(now: Date = new Date()): string {
  // Tanggal kalender di zona waktu WIB (UTC+7), agar "hari ini" sesuai dengan keadaan di lapangan.
  const wib = new Date(now.getTime() + 7 * 3600 * 1000);
  return iso(wib);
}

export function currentWeek(now: Date = new Date()): string {
  return mondayOf(todayIso(now));
}

/** Pilihan minggu: minggu berjalan lalu n minggu sebelumnya (terbaru dulu). */
export function weekOptions(now: Date = new Date(), back = 4): string[] {
  const cur = currentWeek(now);
  return Array.from({ length: back + 1 }, (_, i) => addDays(cur, -7 * i));
}

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** "Senin 17 Nov – Sabtu 22 Nov 2026" untuk label minggu. */
export function weekLabel(monday: string): string {
  const a = parse(monday), b = parse(addDays(monday, 5));
  const f = (d: Date) => `${d.getUTCDate()} ${BULAN[d.getUTCMonth()]}`;
  return `${f(a)} – ${f(b)} ${b.getUTCFullYear()}`;
}

export function isMonday(isoDate: string): boolean {
  return parse(isoDate).getUTCDay() === 1;
}
