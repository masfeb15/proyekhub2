const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

const nf0 = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

export function rupiah(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  const v = Number(n);
  return Number.isFinite(v) ? "Rp " + nf0.format(v) : "—";
}

/** Rp 18,4 M / Rp 1,7 T / Rp 350 jt untuk kartu ringkas. */
export function rupiahRingkas(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  const f = (x: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(x);
  if (a >= 1e12) return `Rp ${f(v / 1e12)} T`;
  if (a >= 1e9) return `Rp ${f(v / 1e9)} M`;
  if (a >= 1e6) return `Rp ${f(v / 1e6)} jt`;
  return rupiah(v);
}

export function persen(n: number | string | null | undefined, digits = 1): string {
  if (n === null || n === undefined || n === "") return "—";
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return new Intl.NumberFormat("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v) + "%";
}

/** Selisih poin dengan tanda, mis. "−5,6 poin" atau "+2,0 poin". */
export function poin(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  const s = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(v));
  return `${v < 0 ? "−" : v > 0 ? "+" : ""}${s} poin`;
}

/** "2026-11-20" -> "20 Nov 2026" (tanpa bergantung pada data locale peramban/server). */
export function tanggal(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return "—";
  return `${Number(m[3])} ${BULAN[Number(m[2]) - 1]} ${m[1]}`;
}
