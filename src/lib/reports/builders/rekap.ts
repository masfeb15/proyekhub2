import { shortWeek } from "@/lib/dashboard/charts";
import { toRpcArgs } from "@/lib/dashboard/params";
import { normalizeDashboard, type DashboardData } from "@/lib/dashboard/types";
import { persen, rupiahRingkas } from "@/lib/format";
import type { ReportDef } from "../catalog";
import { countBy, healthOf, kop, kpi, loadGroups, loadProjects, weighted, type Ctx, type RG, type RP } from "../data";
import type { Column, ReportData, Section } from "../types";

const GRP_COLS = (label: string): Column[] => [
  { key: "grup", label, w: 20 }, { key: "n", label: "Proyek", fmt: "int", w: 7 }, { key: "nilai", label: "Nilai kontrak", fmt: "rupiah" }, { key: "aktual", label: "Aktual", fmt: "pct1" },
  { key: "target", label: "Target", fmt: "pct1" }, { key: "deviasi", label: "Deviasi", fmt: "poin" }, { key: "critical", label: "Critical", fmt: "int", w: 7 }, { key: "warning", label: "Warning", fmt: "int", w: 7 }, { key: "belum_lapor", label: "Belum dilaporkan", fmt: "int", w: 9 },
];
const grpRow = (g: RG) => ({ grup: g.grup, n: g.n, nilai: g.nilai, aktual: g.aktual, target: g.target, deviasi: g.deviasi, critical: g.critical, warning: g.warning, belum_lapor: g.belum_lapor });

async function loadDashboard(ctx: Ctx, limit = 25): Promise<DashboardData> {
  const { data, error } = await ctx.supabase.rpc("fn_dashboard", { ...toRpcArgs({ wilayah: ctx.p.wilayah, area: ctx.p.area, pm: ctx.p.pm, jenis: ctx.p.jenis, tahun: ctx.p.tahun, status: ctx.p.status, minggu: 26, grup: "wilayah" }), p_limit: limit });
  if (error) throw new Error(error.message);
  return normalizeDashboard(data);
}

/** Baris total untuk tabel kelompok: jumlah murni dan angka portofolio dari fn_dashboard (konsisten dengan Dashboard). */
function totalRow(label: string, groups: RG[], d: DashboardData) {
  return { grup: label, n: groups.reduce((a, g) => a + g.n, 0), nilai: groups.reduce((a, g) => a + g.nilai, 0), aktual: d.kpi.progres_aktual, target: d.kpi.progres_target, deviasi: d.kpi.deviasi,
    critical: groups.reduce((a, g) => a + g.critical, 0), warning: groups.reduce((a, g) => a + g.warning, 0), belum_lapor: groups.reduce((a, g) => a + g.belum_lapor, 0) };
}
const groupSection = (id: string, heading: string, label: string, groups: RG[], d: DashboardData, note?: string): Section =>
  ({ id, heading, note, columns: GRP_COLS(label), rows: groups.map(grpRow), totals: groups.length > 0 ? totalRow("Total", groups, d) : undefined, emptyText: "Tidak ada data." });

export async function buildPortofolio(def: ReportDef, ctx: Ctx): Promise<ReportData> {
  const d = await loadDashboard(ctx, 25);
  const [wil, jns] = await Promise.all([loadGroups(ctx, "wilayah"), loadGroups(ctx, "jenis")]);
  const k = d.kpi;
  return {
    ...kop(def, ctx, [], "Ringkasan eksekutif portofolio proyek"),
    kpi: [kpi("Proyek aktif", String(k.aktif)), kpi("Total nilai kontrak", rupiahRingkas(k.nilai_kontrak)), kpi("Target progres (minggu ini)", persen(k.progres_target)), kpi("Realisasi progres", persen(k.progres_aktual), k.progres_aktual === null ? "warn" : undefined),
      kpi("Nilai terealisasi", rupiahRingkas(k.nilai_terealisasi)), kpi("On Track", String(k.on_track), "ok"), kpi("Warning", String(k.warning), k.warning > 0 ? "warn" : undefined), kpi("Critical", String(k.critical), k.critical > 0 ? "crit" : undefined),
      kpi("Belum dilaporkan", String(k.belum_lapor)), kpi("Proyek selesai", String(k.selesai))],
    chart: { judul: "Kurva S portofolio: target vs aktual (26 minggu)", points: d.series.map((s) => ({ label: shortWeek(s.minggu), target: s.target, aktual: s.aktual })) },
    sections: [
      groupSection("wilayah", "Kinerja per wilayah", "Wilayah", wil, d, `Realisasi dihitung dari ${k.berlaporan} proyek yang sudah dilaporkan; target dari ${k.bertarget} proyek berjadwal. Berbobot nilai kontrak.`),
      groupSection("jenis", "Kinerja per jenis proyek", "Jenis proyek", jns, d),
      { id: "aksi", heading: "Proyek yang perlu tindakan segera (Critical)", note: k.critical > 25 ? `Menampilkan 25 terburuk dari ${k.critical} proyek Critical.` : undefined, emptyText: "Tidak ada proyek berstatus Critical.",
        columns: [{ key: "kode", label: "Kode", w: 9 }, { key: "nama", label: "Proyek", w: 28 }, { key: "wilayah", label: "Wilayah", w: 9 }, { key: "pm", label: "PM", w: 11 }, { key: "aktual", label: "Aktual", fmt: "pct1" }, { key: "target", label: "Target", fmt: "pct1" }, { key: "deviasi", label: "Deviasi", fmt: "poin" }, { key: "alasan", label: "Alasan", w: 38 }],
        rows: d.aksi.map((a) => ({ kode: a.kode, nama: a.nama, wilayah: a.wilayah, pm: a.pic_teknik, aktual: a.aktual, target: a.target, deviasi: a.deviasi, alasan: a.alasan.join("; ") })) },
    ],
  };
}

export async function buildWilayah(def: ReportDef, ctx: Ctx): Promise<ReportData> {
  const [d, wil, area] = await Promise.all([loadDashboard(ctx, 1), loadGroups(ctx, "wilayah"), loadGroups(ctx, "area")]);
  const k = d.kpi;
  return {
    ...kop(def, ctx, [], "Kinerja progres per wilayah dan area"),
    kpi: [kpi("Proyek", String(k.jumlah)), kpi("Total nilai kontrak", rupiahRingkas(k.nilai_kontrak)), kpi("Target progres", persen(k.progres_target)), kpi("Realisasi progres", persen(k.progres_aktual)), kpi("Critical", String(k.critical), k.critical > 0 ? "crit" : undefined)],
    sections: [groupSection("wilayah", "Per wilayah", "Wilayah", wil, d, "Aktual, target, dan deviasi berbobot nilai kontrak; baris total memakai angka portofolio yang sama dengan Dashboard."), groupSection("area", "Per area", "Area", area, d)],
  };
}

export async function buildPm(def: ReportDef, ctx: Ctx): Promise<ReportData> {
  const [d, pms, projects] = await Promise.all([loadDashboard(ctx, 1), loadGroups(ctx, "pm"), loadProjects(ctx)]);
  const k = d.kpi;
  const sorted = [...pms].sort((a, b) => b.critical - a.critical || b.nilai - a.nilai);
  const detail = [...projects].sort((a, b) => (a.pic_teknik ?? "~").localeCompare(b.pic_teknik ?? "~") || (a.deviasi_kini ?? 0) - (b.deviasi_kini ?? 0));
  return {
    ...kop(def, ctx, [], "Kinerja per Project Manager (PIC Teknik)"),
    kpi: [kpi("PM", String(pms.length)), kpi("Proyek", String(k.jumlah)), kpi("Realisasi progres", persen(k.progres_aktual)), kpi("Critical", String(k.critical), k.critical > 0 ? "crit" : undefined), kpi("Belum dilaporkan", String(k.belum_lapor))],
    sections: [
      groupSection("pm", "Kinerja per Project Manager", "Project Manager", sorted, d, "Diurutkan menurut jumlah proyek Critical terbanyak."),
      { id: "proyek", heading: "Daftar proyek per Project Manager", emptyText: "Tidak ada proyek.", columns: [{ key: "pm", label: "PM", w: 14 }, { key: "kode", label: "Kode", w: 9 }, { key: "nama", label: "Proyek", w: 30 }, { key: "wilayah", label: "Wilayah", w: 9 }, { key: "aktual", label: "Aktual", fmt: "pct1" }, { key: "target", label: "Target", fmt: "pct1" }, { key: "deviasi", label: "Deviasi", fmt: "poin" }, { key: "health", label: "Status", w: 13 }],
        rows: detail.map((r) => ({ pm: r.pic_teknik ?? "(tanpa PM)", kode: r.kode, nama: r.nama, wilayah: r.wilayah, aktual: r.aktual, target: r.target_kini, deviasi: r.deviasi_kini, health: healthOf(r) })) },
    ],
  };
}

export async function buildDeviasi(def: ReportDef, ctx: Ctx): Promise<ReportData> {
  const projects = await loadProjects(ctx);
  const dev = projects.filter((r) => r.deviasi_kini !== null).sort((a, b) => a.deviasi_kini! - b.deviasi_kini!);
  const belum = projects.filter((r) => r.aktual === null && (r.lifecycle_status === "planning" || r.lifecycle_status === "in_progress"));
  const neg = countBy(dev, (r) => r.deviasi_kini! < 0);
  const avg = weighted(dev, (r) => r.deviasi_kini, (r) => r.nilai_kontrak);
  const worst = dev[0];
  const row = (r: RP) => ({ kode: r.kode, nama: r.nama, wilayah: r.wilayah, pm: r.pic_teknik, aktual: r.aktual, target: r.target_kini, deviasi: r.deviasi_kini, health: healthOf(r), tgl: r.tgl_laporan, selesai: r.target_selesai });
  return {
    ...kop(def, ctx, [], "Selisih progres aktual terhadap target minggu ini"),
    kpi: [kpi("Proyek berdeviasi dihitung", String(dev.length)), kpi("Tertinggal dari target", String(neg), neg > 0 ? "crit" : "ok"), kpi("Deviasi rata-rata berbobot", avg === null ? "—" : `${avg >= 0 ? "+" : "−"}${persen(Math.abs(avg)).replace("%", "")} poin`, avg !== null && avg < 0 ? "crit" : undefined),
      kpi("Deviasi terburuk", worst ? `${persen(Math.abs(worst.deviasi_kini!)).replace("%", "")} poin` : "—", worst ? "crit" : undefined), kpi("Belum dilaporkan", String(belum.length))],
    sections: [
      { id: "deviasi", heading: "Deviasi progres (aktual − target minggu ini)", note: "Terburuk lebih dulu. Hanya proyek yang sudah dilaporkan dan punya jadwal target.", emptyText: "Belum ada proyek dengan laporan dan target.",
        columns: [{ key: "kode", label: "Kode", w: 9 }, { key: "nama", label: "Proyek", w: 30 }, { key: "wilayah", label: "Wilayah", w: 9 }, { key: "pm", label: "PM", w: 11 }, { key: "aktual", label: "Aktual", fmt: "pct1" }, { key: "target", label: "Target minggu ini", fmt: "pct1" }, { key: "deviasi", label: "Deviasi", fmt: "poin" }, { key: "health", label: "Status", w: 11 }, { key: "tgl", label: "Laporan terakhir", fmt: "date" }, { key: "selesai", label: "Target selesai", fmt: "date" }], rows: dev.map(row) },
      { id: "belum", heading: "Belum dilaporkan", emptyText: "Semua proyek aktif sudah dilaporkan.", columns: [{ key: "kode", label: "Kode", w: 9 }, { key: "nama", label: "Proyek", w: 30 }, { key: "wilayah", label: "Wilayah", w: 9 }, { key: "pm", label: "PM", w: 11 }, { key: "target", label: "Target minggu ini", fmt: "pct1" }, { key: "lama", label: "Progres sistem lama", fmt: "pct1" }, { key: "health", label: "Status", w: 13 }, { key: "selesai", label: "Target selesai", fmt: "date" }],
        rows: belum.map((r) => ({ kode: r.kode, nama: r.nama, wilayah: r.wilayah, pm: r.pic_teknik, target: r.target_kini, lama: r.progres_legacy, health: healthOf(r), selesai: r.target_selesai })) },
    ],
  };
}
