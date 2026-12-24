import { todayIso } from "@/lib/catat/week";
import { persen, rupiahRingkas } from "@/lib/format";
import type { ReportDef } from "../catalog";
import { countBy, daysBetween, delayData, healthOf, kop, kpi, LIFE, loadGroups, loadProjects, type Ctx, type RG } from "../data";
import type { Column, ReportData } from "../types";

const ID: Column[] = [{ key: "kode", label: "Kode", w: 9 }, { key: "proyek", label: "Proyek", w: 30 }, { key: "wilayah", label: "Wilayah", w: 9 }, { key: "pm", label: "PM", w: 11 }];
const AKT: Record<string, string> = { terlambat: "Terlambat", berpotensi_terlambat: "Berpotensi terlambat" };

export async function buildKeterlambatan(def: ReportDef, ctx: Ctx): Promise<ReportData> {
  const projects = await loadProjects(ctx);
  const today = todayIso(ctx.now);
  const by = new Map(projects.map((r) => [r.id, r]));
  const late = projects
    .filter((r) => (r.lifecycle_status === "planning" || r.lifecycle_status === "in_progress") && r.target_selesai !== null && r.target_selesai < today && (r.aktual ?? r.progres_legacy ?? 0) < 100)
    .map((r) => ({ r, hari: daysBetween(r.target_selesai!, today), prog: r.aktual ?? r.progres_legacy ?? 0, sumber: r.aktual !== null ? "Laporan" : r.progres_legacy !== null ? "Sistem lama" : "Belum ada" }))
    .sort((a, b) => b.hari - a.hari);
  const d = await delayData(ctx, projects.map((r) => r.id));
  const nTerlambat = countBy(d.activities, (a) => a.status === "terlambat");
  const idc = (id: number) => { const r = by.get(id)!; return { kode: r.kode, proyek: r.nama, wilayah: r.wilayah, pm: r.pic_teknik }; };
  return {
    ...kop(def, ctx, [["Per tanggal", today]], "Proyek melewati target selesai, aktivitas terlambat, dan milestone terlambat"),
    kpi: [kpi("Proyek melewati target selesai", String(late.length), late.length > 0 ? "crit" : "ok"), kpi("Terlambat > 90 hari", String(countBy(late, (x) => x.hari > 90)), "crit"), kpi("Aktivitas terlambat", String(nTerlambat), nTerlambat > 0 ? "crit" : undefined),
      kpi("Aktivitas berpotensi terlambat", String(d.activities.length - nTerlambat), "warn"), kpi("Milestone terlambat", String(d.milestones.length), d.milestones.length > 0 ? "warn" : undefined)],
    sections: [
      { id: "proyek", heading: "Proyek melewati target selesai", note: "Progres memakai laporan terbaru; bila belum ada laporan dipakai progres sistem lama. Terlambat terlama lebih dulu.", emptyText: "Tidak ada proyek yang melewati target selesai.",
        columns: [...ID, { key: "target", label: "Target selesai", fmt: "date" }, { key: "hari", label: "Terlambat (hari)", fmt: "int", w: 9 }, { key: "prog", label: "Progres", fmt: "pct1" }, { key: "sumber", label: "Sumber progres", w: 12 }, { key: "nilai", label: "Nilai kontrak", fmt: "rupiah" }, { key: "health", label: "Status", w: 13 }],
        rows: late.map((x) => ({ kode: x.r.kode, proyek: x.r.nama, wilayah: x.r.wilayah, pm: x.r.pic_teknik, target: x.r.target_selesai, hari: x.hari, prog: x.prog, sumber: x.sumber, nilai: x.r.nilai_kontrak, health: healthOf(x.r) })) },
      { id: "aktivitas", heading: "Aktivitas terlambat dan berpotensi terlambat", emptyText: "Tidak ada aktivitas terlambat.", columns: [...ID, { key: "aktivitas", label: "Aktivitas", w: 26 }, { key: "mulai", label: "Rencana mulai", fmt: "date" }, { key: "selesai", label: "Rencana selesai", fmt: "date" }, { key: "persen", label: "Selesai", fmt: "pct0" }, { key: "seharusnya", label: "Seharusnya", fmt: "pct0" }, { key: "hari", label: "Terlambat (hari)", fmt: "int", w: 9 }, { key: "status", label: "Status", w: 14 }],
        rows: d.activities.filter((a) => by.has(a.project_id)).map((a) => ({ ...idc(a.project_id), aktivitas: a.nama, mulai: a.rencana_mulai, selesai: a.rencana_selesai, persen: Number(a.persen), seharusnya: Math.round(Number(a.persen_rencana)), hari: a.rencana_selesai < today ? daysBetween(a.rencana_selesai, today) : null, status: AKT[a.status] ?? a.status })) },
      { id: "milestone", heading: "Milestone terlambat", emptyText: "Tidak ada milestone terlambat.", columns: [...ID, { key: "milestone", label: "Milestone", w: 28 }, { key: "tanggal", label: "Tanggal rencana", fmt: "date" }, { key: "hari", label: "Terlambat (hari)", fmt: "int", w: 9 }],
        rows: d.milestones.filter((m) => by.has(m.project_id)).map((m) => ({ ...idc(m.project_id), milestone: m.nama, tanggal: m.tanggal, hari: daysBetween(m.tanggal, today) })) },
    ],
  };
}

const GRP: Column[] = [{ key: "grup", label: "Kelompok", w: 20 }, { key: "n", label: "Proyek", fmt: "int", w: 7 }, { key: "nilai", label: "Nilai kontrak", fmt: "rupiah" }, { key: "terealisasi", label: "Nilai terealisasi", fmt: "rupiah" }, { key: "sisa", label: "Sisa nilai", fmt: "rupiah" }, { key: "aktual", label: "Aktual berbobot", fmt: "pct1" }];
const grpRows = (g: RG[]) => g.map((x) => ({ grup: x.grup, n: x.n, nilai: x.nilai, terealisasi: x.nilai_terealisasi, sisa: x.nilai - x.nilai_terealisasi, aktual: x.aktual }));

export async function buildNilaiKontrak(def: ReportDef, ctx: Ctx): Promise<ReportData> {
  const [projects, wil, jns] = await Promise.all([loadProjects(ctx), loadGroups(ctx, "wilayah"), loadGroups(ctx, "jenis")]);
  const rows = projects.map((r) => {
    const terealisasi = r.aktual !== null ? (r.nilai_kontrak * r.aktual) / 100 : null;
    return { kode: r.kode, proyek: r.nama, wilayah: r.wilayah, pm: r.pic_teknik, tahun: r.tahun_kontrak, status: LIFE[r.lifecycle_status] ?? r.lifecycle_status, nilai: r.nilai_kontrak, rab: r.rab_total, selisih: r.rab_total !== null ? r.rab_total - r.nilai_kontrak : null,
      ppn: r.ppn_rate, rab_ppn: r.rab_total_ppn, aktual: r.aktual, terealisasi, sisa: terealisasi !== null ? r.nilai_kontrak - terealisasi : null, hpp: r.nilai_hpp, tertagih: r.tertagih, retensi: r.nilai_retensi, term: r.term_payment, customer: r.customer };
  });
  const sum = (f: (x: (typeof rows)[number]) => number | null) => rows.reduce((a, x) => a + (f(x) ?? 0), 0);
  const total = sum((x) => x.nilai), terealisasi = sum((x) => x.terealisasi), rab = sum((x) => x.rab);
  const adaRab = rows.filter((x) => x.rab !== null);
  return {
    ...kop(def, ctx, [], "Nilai kontrak sebelum PPN, RAB aktif, dan nilai terealisasi"),
    kpi: [kpi("Proyek", String(rows.length)), kpi("Total nilai kontrak", rupiahRingkas(total)), kpi("Total RAB aktif", rupiahRingkas(rab)), kpi("Nilai terealisasi", rupiahRingkas(terealisasi)), kpi("Proyek ber-RAB aktif", `${adaRab.length} dari ${rows.length}`),
      kpi("Tertagih (info)", rupiahRingkas(sum((x) => x.tertagih))), kpi("Realisasi / kontrak", total > 0 ? persen((terealisasi / total) * 100) : "—")],
    sections: [
      { id: "proyek", heading: "Nilai kontrak per proyek", note: "Nilai terealisasi = nilai kontrak × progres aktual (proyek yang sudah dilaporkan). HPP, tertagih, dan retensi adalah informasi dari data lama dan tidak dihitung ulang. Selisih RAB − kontrak hanya peringatan.", emptyText: "Tidak ada proyek.",
        columns: [...ID, { key: "tahun", label: "Tahun", fmt: "text", w: 6 }, { key: "status", label: "Status", w: 10, excelOnly: true }, { key: "nilai", label: "Nilai kontrak", fmt: "rupiah" }, { key: "rab", label: "RAB aktif (sebelum PPN)", fmt: "rupiah" }, { key: "selisih", label: "Selisih RAB − kontrak", fmt: "rupiah", excelOnly: true }, { key: "ppn", label: "PPN (%)", fmt: "pct0", w: 6, excelOnly: true }, { key: "rab_ppn", label: "RAB + PPN", fmt: "rupiah", excelOnly: true },
          { key: "aktual", label: "Aktual", fmt: "pct1" }, { key: "terealisasi", label: "Nilai terealisasi", fmt: "rupiah" }, { key: "sisa", label: "Sisa nilai", fmt: "rupiah" }, { key: "hpp", label: "HPP (info)", fmt: "rupiah", excelOnly: true }, { key: "tertagih", label: "Tertagih (info)", fmt: "rupiah", excelOnly: true }, { key: "retensi", label: "Nilai retensi (info)", fmt: "rupiah", excelOnly: true }, { key: "customer", label: "Customer", w: 18, excelOnly: true }, { key: "term", label: "Term payment", w: 30, excelOnly: true }],
        rows: rows.map((x) => ({ ...x, tahun: x.tahun === null ? null : String(x.tahun) })), totals: { kode: "Total", nilai: total, rab, terealisasi, sisa: sum((x) => x.sisa), selisih: sum((x) => x.selisih), hpp: sum((x) => x.hpp), tertagih: sum((x) => x.tertagih), retensi: sum((x) => x.retensi) } },
      { id: "wilayah", heading: "Per wilayah", columns: GRP, rows: grpRows(wil), emptyText: "Tidak ada data." },
      { id: "jenis", heading: "Per jenis proyek", columns: GRP, rows: grpRows(jns), emptyText: "Tidak ada data." },
    ],
  };
}
