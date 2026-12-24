export type Periode = "tanggal" | "minggu" | "bulan" | "tidak";
export type Format = "xlsx" | "pdf" | "csv";

export interface ReportDef {
  slug: string;
  nama: string;
  ringkas: string;
  periode: Periode;
  /** bagian laporan yang ikut diekspor ke CSV bila ada beberapa (CSV hanya memuat satu bagian) */
  formats: Format[];
}

/** Sembilan jenis laporan. Daftar ini dirancang dari kisi menu awal ("harian, mingguan, bulanan, rekap, deviasi, keterlambatan, nilai kontrak"). */
export const REPORTS: ReportDef[] = [
  { slug: "harian", nama: "Laporan Harian", ringkas: "Catatan lapangan, kendala, foto, dan aktivitas yang berjalan pada satu hari.", periode: "tanggal", formats: ["xlsx", "pdf", "csv"] },
  { slug: "mingguan", nama: "Laporan Mingguan", ringkas: "Progres per proyek pada satu minggu: aktual, kenaikan, target, deviasi, dan proyek yang belum melapor.", periode: "minggu", formats: ["xlsx", "pdf", "csv"] },
  { slug: "bulanan", nama: "Laporan Bulanan", ringkas: "Progres awal dan akhir bulan, kenaikan, milestone tercapai, dan kendala baru per proyek.", periode: "bulan", formats: ["xlsx", "pdf", "csv"] },
  { slug: "rekap-portofolio", nama: "Rekap Portofolio", ringkas: "Ringkasan eksekutif: KPI, Kurva S portofolio, kinerja per wilayah dan jenis, serta proyek yang perlu tindakan.", periode: "tidak", formats: ["xlsx", "pdf", "csv"] },
  { slug: "rekap-wilayah", nama: "Rekap per Wilayah dan Area", ringkas: "Kinerja progres, nilai kontrak, dan jumlah proyek Critical/Warning per wilayah dan area.", periode: "tidak", formats: ["xlsx", "pdf", "csv"] },
  { slug: "rekap-pm", nama: "Rekap per Project Manager", ringkas: "Kinerja tiap PM (PIC Teknik) beserta daftar proyeknya.", periode: "tidak", formats: ["xlsx", "pdf", "csv"] },
  { slug: "deviasi", nama: "Laporan Deviasi", ringkas: "Proyek diurutkan menurut selisih aktual terhadap target minggu ini, terburuk lebih dulu.", periode: "tidak", formats: ["xlsx", "pdf", "csv"] },
  { slug: "keterlambatan", nama: "Laporan Keterlambatan", ringkas: "Proyek melewati target selesai, aktivitas terlambat atau berpotensi terlambat, dan milestone terlambat.", periode: "tidak", formats: ["xlsx", "pdf", "csv"] },
  { slug: "nilai-kontrak", nama: "Laporan Nilai Kontrak", ringkas: "Nilai kontrak, RAB aktif dan PPN, nilai terealisasi, sisa nilai, serta informasi HPP, tertagih, dan retensi.", periode: "tidak", formats: ["xlsx", "pdf", "csv"] },
];

export const reportBySlug = (slug: string) => REPORTS.find((r) => r.slug === slug) ?? null;
