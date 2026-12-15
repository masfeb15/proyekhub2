export interface DashKpi {
  jumlah: number; aktif: number; nilai_kontrak: number; on_track: number; belum_lapor: number; warning: number; critical: number;
  berlaporan: number; bertarget: number; perlu_dilengkapi: number; progres_aktual: number | null; progres_target: number | null;
  deviasi: number | null; nilai_terealisasi: number; selesai: number; kendala_terbuka: number;
}
export interface DashSeriesPoint { minggu: string; target: number | null; aktual: number | null; n_target: number; n_aktual: number }
export interface DashGroup {
  grup: string; n: number; nilai: number; aktual: number | null; target: number | null; deviasi: number | null;
  critical: number; warning: number; belum_lapor: number; berlaporan: number;
}
export interface DashProjectRow { id: number; kode: string; nama: string; wilayah: string | null; pic_teknik: string | null; aktual: number | null; target: number | null; deviasi: number | null }
export interface DashAksi extends DashProjectRow { alasan: string[] }
export interface DashboardData {
  kpi: DashKpi;
  series: DashSeriesPoint[];
  grup: Record<"wilayah" | "area" | "jenis" | "pm", DashGroup[]>;
  ranking_progres: DashProjectRow[];
  ranking_deviasi: DashProjectRow[];
  aksi: DashAksi[];
  komposisi: { lifecycle: Record<string, number> };
}

const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const nn = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** Menormalkan JSON dari database (angka numerik datang sebagai angka/teks) ke bentuk yang pasti. */
export function normalizeDashboard(raw: unknown): DashboardData {
  const r = (raw ?? {}) as Record<string, any>;
  const k = r.kpi ?? {};
  const row = (x: any): DashProjectRow => ({ id: n(x.id), kode: String(x.kode), nama: String(x.nama), wilayah: x.wilayah ?? null, pic_teknik: x.pic_teknik ?? null, aktual: nn(x.aktual), target: nn(x.target), deviasi: nn(x.deviasi) });
  const grp = (a: any[] | undefined): DashGroup[] => (a ?? []).map((x) => ({ grup: String(x.grup), n: n(x.n), nilai: n(x.nilai), aktual: nn(x.aktual), target: nn(x.target), deviasi: nn(x.deviasi), critical: n(x.critical), warning: n(x.warning), belum_lapor: n(x.belum_lapor), berlaporan: n(x.berlaporan) }));
  return {
    kpi: {
      jumlah: n(k.jumlah), aktif: n(k.aktif), nilai_kontrak: n(k.nilai_kontrak), on_track: n(k.on_track), belum_lapor: n(k.belum_lapor), warning: n(k.warning), critical: n(k.critical),
      berlaporan: n(k.berlaporan), bertarget: n(k.bertarget), perlu_dilengkapi: n(k.perlu_dilengkapi), progres_aktual: nn(k.progres_aktual), progres_target: nn(k.progres_target),
      deviasi: nn(k.deviasi), nilai_terealisasi: n(k.nilai_terealisasi), selesai: n(k.selesai), kendala_terbuka: n(k.kendala_terbuka),
    },
    series: (r.series ?? []).map((x: any) => ({ minggu: String(x.minggu), target: nn(x.target), aktual: nn(x.aktual), n_target: n(x.n_target), n_aktual: n(x.n_aktual) })),
    grup: { wilayah: grp(r.grup?.wilayah), area: grp(r.grup?.area), jenis: grp(r.grup?.jenis), pm: grp(r.grup?.pm) },
    ranking_progres: (r.ranking_progres ?? []).map(row),
    ranking_deviasi: (r.ranking_deviasi ?? []).map(row),
    aksi: (r.aksi ?? []).map((x: any) => ({ ...row(x), alasan: (x.alasan ?? []).map(String) })),
    komposisi: { lifecycle: Object.fromEntries(Object.entries(r.komposisi?.lifecycle ?? {}).map(([a, b]) => [a, n(b)])) },
  };
}
