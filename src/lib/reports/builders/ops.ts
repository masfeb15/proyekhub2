import { addDays } from "@/lib/catat/week";
import { persen } from "@/lib/format";
import type { ReportDef } from "../catalog";
import { countBy, dayData, healthOf, kop, kpi, loadProjects, monthCounts, progressAt, weighted, type Ctx, type RP } from "../data";
import { monthEnd, monthStart } from "../params";
import type { Column, ReportData } from "../types";

const ID: Column[] = [{ key: "kode", label: "Kode", w: 9 }, { key: "proyek", label: "Proyek", w: 30 }, { key: "wilayah", label: "Wilayah", w: 9 }, { key: "pm", label: "PM", w: 11 }];
const idCells = (r: RP) => ({ kode: r.kode, proyek: r.nama, wilayah: r.wilayah, pm: r.pic_teknik });
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const AKT_STATUS: Record<string, string> = { berjalan: "Berjalan", terlambat: "Terlambat", berpotensi_terlambat: "Berpotensi terlambat", belum_mulai: "Belum mulai", selesai: "Selesai" };

export async function buildHarian(def: ReportDef, ctx: Ctx): Promise<ReportData> {
  const projects = await loadProjects(ctx);
  const by = new Map(projects.map((r) => [r.id, r]));
  const d = await dayData(ctx, projects.map((r) => r.id), ctx.p.tanggal);
  const fotoTotal = d.foto.reduce((a, f) => a + f.n, 0);
  const kendala = d.notes.filter((n) => n.jenis === "kendala");
  const medan = [...new Set(d.notes.map((n) => n.project_id))].length;
  const tgl = ctx.p.tanggal;
  return {
    ...kop(def, ctx, [["Tanggal", tgl]], "Catatan lapangan, kendala, foto, dan aktivitas yang berjalan"),
    kpi: [kpi("Proyek dengan catatan", String(medan)), kpi("Catatan lapangan", String(d.notes.length - kendala.length)), kpi("Kendala dicatat", String(kendala.length), kendala.length > 0 ? "warn" : undefined),
      kpi("Aktivitas berjalan", String(d.activities.length)), kpi("Foto diunggah", String(fotoTotal))],
    sections: [
      { id: "catatan", heading: "Catatan lapangan dan kendala", emptyText: "Tidak ada catatan pada tanggal ini.", columns: [...ID, { key: "jenis", label: "Jenis", w: 9 }, { key: "judul", label: "Judul", w: 24 }, { key: "isi", label: "Keterangan", w: 36 }, { key: "prioritas", label: "Prioritas", w: 9 }, { key: "status", label: "Status", w: 10 }],
        rows: d.notes.map((n) => { const r = by.get(n.project_id)!; return { ...idCells(r), jenis: n.jenis === "kendala" ? "Kendala" : "Catatan", judul: n.judul, isi: n.isi, prioritas: n.prioritas, status: n.status }; }) },
      { id: "aktivitas", heading: "Aktivitas yang berjalan pada tanggal ini", note: "Aktivitas yang rencananya mencakup tanggal ini dan belum selesai.", emptyText: "Tidak ada aktivitas terjadwal pada tanggal ini.",
        columns: [...ID, { key: "aktivitas", label: "Aktivitas", w: 28 }, { key: "mulai", label: "Rencana mulai", fmt: "date" }, { key: "selesai", label: "Rencana selesai", fmt: "date" }, { key: "persen", label: "Selesai", fmt: "pct0" }, { key: "seharusnya", label: "Seharusnya", fmt: "pct0" }, { key: "status", label: "Status", w: 14 }],
        rows: d.activities.map((a) => ({ ...idCells(by.get(a.project_id)!), aktivitas: a.nama, mulai: a.rencana_mulai, selesai: a.rencana_selesai, persen: Number(a.persen), seharusnya: Math.round(Number(a.persen_rencana)), status: AKT_STATUS[a.status] ?? a.status })) },
      { id: "foto", heading: "Foto yang diunggah", emptyText: "Tidak ada foto diunggah pada tanggal ini.", columns: [...ID, { key: "n", label: "Jumlah foto", fmt: "int" }],
        rows: d.foto.filter((f) => by.has(f.project_id)).map((f) => ({ ...idCells(by.get(f.project_id)!), n: f.n })) },
    ],
  };
}

export async function buildMingguan(def: ReportDef, ctx: Ctx): Promise<ReportData> {
  const projects = await loadProjects(ctx);
  const ids = projects.map((r) => r.id), w = ctx.p.minggu;
  const [cur, prev] = await Promise.all([progressAt(ctx, ids, w), progressAt(ctx, ids, addDays(w, -1))]);
  const lapor = projects.filter((r) => cur.get(r.id)?.tanggal_minggu === w);
  const belum = projects.filter((r) => cur.get(r.id)?.tanggal_minggu !== w && (r.lifecycle_status === "planning" || r.lifecycle_status === "in_progress"));
  const aktualP = weighted(lapor, (r) => cur.get(r.id)!.aktual, (r) => r.nilai_kontrak);
  const prevP = weighted(lapor, (r) => prev.get(r.id)?.aktual ?? 0, (r) => r.nilai_kontrak);
  const naik = aktualP !== null && prevP !== null ? aktualP - prevP : null;
  const crit = countBy(lapor, (r) => r.health_status === "critical");
  const row = (r: RP) => { const c = cur.get(r.id)!, pv = prev.get(r.id); return { ...idCells(r), prev: pv?.aktual ?? null, aktual: c.aktual, naik: c.aktual !== null ? c.aktual - (pv?.aktual ?? 0) : null, target: c.target, deviasi: c.deviasi, health: healthOf(r), catatan: c.catatan }; };
  return {
    ...kop(def, ctx, [["Minggu (Senin)", w]], `Minggu ${w} s.d. ${addDays(w, 5)}`),
    kpi: [kpi("Proyek terfilter", String(projects.length)), kpi("Melapor minggu ini", String(lapor.length), "ok"), kpi("Belum melapor", String(belum.length), belum.length > 0 ? "warn" : undefined),
      kpi("Aktual portofolio", aktualP === null ? "—" : persen(aktualP)), kpi("Kenaikan minggu ini", naik === null ? "—" : `${naik >= 0 ? "+" : "−"}${persen(Math.abs(naik)).replace("%", "")} poin`), kpi("Critical", String(crit), crit > 0 ? "crit" : undefined)],
    sections: [
      { id: "melapor", heading: "Proyek yang melapor", note: "Aktual dan target adalah kumulatif pada minggu laporan; kenaikan = aktual − laporan sebelumnya.", emptyText: "Belum ada proyek yang melapor pada minggu ini.",
        columns: [...ID, { key: "prev", label: "Aktual sebelumnya", fmt: "pct1" }, { key: "aktual", label: "Aktual minggu ini", fmt: "pct1" }, { key: "naik", label: "Kenaikan", fmt: "poin" }, { key: "target", label: "Target", fmt: "pct1" }, { key: "deviasi", label: "Deviasi", fmt: "poin" }, { key: "health", label: "Status", w: 12 }, { key: "catatan", label: "Catatan laporan", w: 28, excelOnly: true }],
        rows: lapor.map(row).sort((a, b) => (Number(a.deviasi ?? 0)) - (Number(b.deviasi ?? 0))) },
      { id: "belum", heading: "Proyek belum melapor", emptyText: "Semua proyek terfilter sudah melapor.", columns: [...ID, { key: "terakhir", label: "Laporan terakhir", fmt: "date" }, { key: "aktual", label: "Aktual terakhir", fmt: "pct1" }, { key: "lama", label: "Progres sistem lama", fmt: "pct1" }, { key: "health", label: "Status", w: 14 }],
        rows: belum.map((r) => { const c = cur.get(r.id); return { ...idCells(r), terakhir: c?.tanggal_minggu ?? null, aktual: c?.aktual ?? null, lama: r.progres_legacy, health: healthOf(r) }; }) },
    ],
  };
}

export async function buildBulanan(def: ReportDef, ctx: Ctx): Promise<ReportData> {
  const projects = await loadProjects(ctx);
  const ids = projects.map((r) => r.id), b = ctx.p.bulan, s = monthStart(b), e = monthEnd(b);
  const [awal, akhir, cnt] = await Promise.all([progressAt(ctx, ids, addDays(s, -1)), progressAt(ctx, ids, e), monthCounts(ctx, ids, s, e)]);
  const rows = projects.map((r) => {
    const a0 = awal.get(r.id)?.aktual ?? null, a1 = akhir.get(r.id), c = cnt.get(r.id);
    const aktual1 = a1?.aktual ?? null;
    return { r, a0, aktual1, naik: aktual1 !== null ? aktual1 - (a0 ?? 0) : null, target: a1?.target ?? null, deviasi: a1?.deviasi ?? null, laporan: c?.laporan ?? 0, milestone: c?.milestone ?? 0, kendala: c?.kendala ?? 0, selesai: c?.aktivitas_selesai ?? 0, tglAkhir: a1?.tanggal_minggu ?? null };
  });
  const aktif = rows.filter((x) => x.laporan > 0);
  const naikP = (() => { const w1 = weighted(aktif, (x) => x.aktual1, (x) => x.r.nilai_kontrak), w0 = weighted(aktif, (x) => x.a0 ?? 0, (x) => x.r.nilai_kontrak); return w1 !== null && w0 !== null ? w1 - w0 : null; })();
  const wil = new Map<string, typeof rows>();
  for (const x of rows) { const k = x.r.wilayah ?? "(tanpa wilayah)"; wil.set(k, [...(wil.get(k) ?? []), x]); }
  const [yy, mm] = b.split("-").map(Number);
  return {
    ...kop(def, ctx, [["Bulan", `${BULAN[mm - 1]} ${yy}`]], `${BULAN[mm - 1]} ${yy}`),
    kpi: [kpi("Proyek terfilter", String(projects.length)), kpi("Melapor di bulan ini", String(aktif.length), "ok"), kpi("Kenaikan portofolio", naikP === null ? "—" : `+${persen(naikP).replace("%", "")} poin`),
      kpi("Milestone tercapai", String(rows.reduce((a, x) => a + x.milestone, 0))), kpi("Kendala baru", String(rows.reduce((a, x) => a + x.kendala, 0)), "warn"), kpi("Aktivitas selesai", String(rows.reduce((a, x) => a + x.selesai, 0)))],
    sections: [
      { id: "proyek", heading: "Progres bulanan per proyek", note: "Awal bulan = laporan terakhir sebelum tanggal 1; akhir bulan = laporan terakhir hingga akhir bulan. Target dan deviasi diambil pada minggu laporan akhir bulan.", emptyText: "Tidak ada proyek.",
        columns: [...ID, { key: "a0", label: "Awal bulan", fmt: "pct1" }, { key: "a1", label: "Akhir bulan", fmt: "pct1" }, { key: "naik", label: "Kenaikan", fmt: "poin" }, { key: "target", label: "Target akhir bulan", fmt: "pct1" }, { key: "deviasi", label: "Deviasi", fmt: "poin" }, { key: "laporan", label: "Laporan", fmt: "int", w: 7 }, { key: "milestone", label: "Milestone", fmt: "int", w: 8 }, { key: "kendala", label: "Kendala baru", fmt: "int", w: 8 }],
        rows: rows.map((x) => ({ ...idCells(x.r), a0: x.a0, a1: x.aktual1, naik: x.naik, target: x.target, deviasi: x.deviasi, laporan: x.laporan, milestone: x.milestone, kendala: x.kendala })) },
      { id: "wilayah", heading: "Ringkasan per wilayah", note: "Rata-rata berbobot nilai kontrak dari proyek yang melapor pada bulan ini.", emptyText: "Tidak ada data.",
        columns: [{ key: "wilayah", label: "Wilayah", w: 16 }, { key: "n", label: "Proyek melapor", fmt: "int" }, { key: "nilai", label: "Nilai kontrak", fmt: "rupiah" }, { key: "a0", label: "Awal bulan", fmt: "pct1" }, { key: "a1", label: "Akhir bulan", fmt: "pct1" }, { key: "naik", label: "Kenaikan", fmt: "poin" }],
        rows: [...wil.entries()].map(([k, xs]) => { const ap = xs.filter((x) => x.laporan > 0); const w0 = weighted(ap, (x) => x.a0 ?? 0, (x) => x.r.nilai_kontrak), w1 = weighted(ap, (x) => x.aktual1, (x) => x.r.nilai_kontrak); return { wilayah: k, n: ap.length, nilai: ap.reduce((a, x) => a + x.r.nilai_kontrak, 0), a0: w0, a1: w1, naik: w0 !== null && w1 !== null ? w1 - w0 : null }; }).sort((a, b) => b.nilai - a.nilai) },
    ],
  };
}
