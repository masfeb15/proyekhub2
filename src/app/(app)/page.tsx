import type { Metadata } from "next";
import Link from "next/link";
import { AlertOctagon, AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { getFilterOptions } from "@/lib/projects/queries";
import { getDashboard } from "@/lib/dashboard/queries";
import { dashHref, drillHref, parseDashParams, type GrupBy } from "@/lib/dashboard/params";
import { monthlyFromSeries } from "@/lib/dashboard/charts";
import type { DashGroup, DashProjectRow } from "@/lib/dashboard/types";
import { currentWeek } from "@/lib/catat/week";
import { persen, poin, rupiah, rupiahRingkas } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DashFilters } from "@/components/dashboard/filters";
import { CurveChart, GroupBars, MonthlyBars, StatusDonut } from "@/components/dashboard/charts";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

const GRUP_LABEL: Record<GrupBy, string> = { wilayah: "Wilayah", area: "Area", jenis: "Jenis proyek", pm: "Project Manager" };

function Kpi({ label, value, sub, href, tone }: { label: string; value: string; sub?: React.ReactNode; href?: string; tone?: "ok" | "warn" | "crit" }) {
  const body = (
    <CardContent className="p-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={cn("text-2xl font-bold tabular", tone === "ok" && "text-ok", tone === "warn" && "text-warn", tone === "crit" && "text-crit")}>{value}</div>
      {sub ? <div className="mt-0.5 text-xs text-muted">{sub}</div> : null}
    </CardContent>
  );
  return <Card className={href ? "transition-colors hover:bg-canvas" : ""}>{href ? <Link href={href} className="block">{body}</Link> : body}</Card>;
}

function RankList({ rows, mode }: { rows: DashProjectRow[]; mode: "progres" | "deviasi" }) {
  if (rows.length === 0) return <p className="text-sm text-muted">Belum ada proyek dengan laporan progres.</p>;
  return (
    <ol className="divide-y divide-line">
      {rows.map((r, i) => (
        <li key={r.id}>
          <Link href={`/proyek/${r.id}`} className="flex min-h-12 items-center gap-3 py-1.5 hover:bg-canvas">
            <span className="w-5 shrink-0 text-center text-xs font-bold text-muted tabular">{i + 1}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{r.nama}</span><span className="block truncate text-xs text-muted">{r.kode} · {[r.wilayah, r.pic_teknik].filter(Boolean).join(" · ") || "—"}</span></span>
            <span className={cn("shrink-0 text-sm font-bold tabular", mode === "deviasi" && (r.deviasi ?? 0) < 0 && "text-crit")}>{mode === "progres" ? persen(r.aktual) : poin(r.deviasi)}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function GroupTable({ rows }: { rows: DashGroup[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs sm:min-w-[34rem] sm:text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr><th className="py-1.5 font-semibold">Kelompok</th><th className="py-1.5 text-right font-semibold">Proyek</th><th className="hidden py-1.5 text-right font-semibold sm:table-cell">Nilai kontrak</th><th className="py-1.5 text-right font-semibold">Aktual</th><th className="py-1.5 text-right font-semibold">Target</th><th className="py-1.5 text-right font-semibold">Deviasi</th><th className="py-1.5 text-right font-semibold">Crit.</th><th className="hidden py-1.5 text-right font-semibold sm:table-cell">Warn.</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((g) => (
            <tr key={g.grup}>
              <td className="py-1.5 font-medium">{g.grup}</td>
              <td className="py-1.5 text-right tabular">{g.n}</td>
              <td className="hidden py-1.5 text-right tabular sm:table-cell">{rupiahRingkas(g.nilai)}</td>
              <td className="py-1.5 text-right tabular">{persen(g.aktual)}</td>
              <td className="py-1.5 text-right tabular">{persen(g.target)}</td>
              <td className={cn("py-1.5 text-right tabular", (g.deviasi ?? 0) < 0 && "font-bold text-crit")}>{poin(g.deviasi)}</td>
              <td className={cn("py-1.5 text-right tabular", g.critical > 0 && "font-bold text-crit")}>{g.critical}</td>
              <td className={cn("hidden py-1.5 text-right tabular sm:table-cell", g.warning > 0 && "text-warn")}>{g.warning}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { profile } = await requireProfile();
  const p = parseDashParams(await searchParams);
  const [{ data, error }, opts] = await Promise.all([getDashboard(p), getFilterOptions()]);

  const header = <PageHeader title="Dashboard" description={`Halo, ${profile.nama}. Angka dihitung berbobot nilai kontrak dari laporan terbaru tiap proyek.`} />;
  if (error || !data) {
    return (
      <>
        {header}
        <DashFilters p={p} opts={opts} />
        <Card><CardContent className="text-sm font-medium text-crit">Dashboard tidak dapat dimuat: {error ?? "tidak ada data"}. Pastikan migrasi 0010 sudah dijalankan.</CardContent></Card>
      </>
    );
  }
  const { kpi } = data;
  const grup = data.grup[p.grup];
  const monthly = monthlyFromSeries(data.series);
  const sisaLapor = kpi.aktif - kpi.berlaporan;

  return (
    <>
      {header}
      <DashFilters p={p} opts={opts} />

      <section aria-label="Indikator utama" className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="Proyek aktif" value={String(kpi.aktif)} sub={kpi.jumlah !== kpi.aktif ? `dari ${kpi.jumlah} proyek terfilter` : "Planning + In Progress"} href={drillHref("/proyek", p)} />
        <Kpi label="Total nilai kontrak" value={rupiahRingkas(kpi.nilai_kontrak)} sub={`${rupiah(kpi.nilai_kontrak)} · sebelum PPN`} />
        <Kpi label="Target progres (minggu ini)" value={persen(kpi.progres_target)} sub={`dari ${kpi.bertarget} proyek bertarget`} />
        <Kpi label="Realisasi progres" value={persen(kpi.progres_aktual)} sub={<>dari {kpi.berlaporan} proyek dilaporkan{kpi.deviasi !== null ? <> · <span className={cn("font-semibold", kpi.deviasi < 0 ? "text-crit" : "text-ok")}>{poin(kpi.deviasi)}</span> vs target</> : null}</>} />
        <Kpi label="Nilai terealisasi" value={rupiahRingkas(kpi.nilai_terealisasi)} sub="kontrak × progres, proyek dilaporkan" />
        <Kpi label="Proyek selesai" value={String(kpi.selesai)} sub="Completed pada filter ini" href={drillHref("/proyek", { ...p, status: "completed" })} />
        <Kpi label="On Track" value={String(kpi.on_track)} tone="ok" href={drillHref("/proyek", p, { health: "on_track", lapor: "ada" })} sub="sudah dilaporkan, deviasi dalam batas" />
        <Kpi label="Belum dilaporkan" value={String(kpi.belum_lapor)} href={drillHref("/proyek", p, { health: "on_track", lapor: "belum" })} sub="belum ada laporan progres" />
        <Kpi label="Warning" value={String(kpi.warning)} tone="warn" href={drillHref("/proyek", p, { health: "warning" })} sub="perlu dipantau" />
        <Kpi label="Critical" value={String(kpi.critical)} tone="crit" href={drillHref("/proyek", p, { health: "critical" })} sub="perlu tindakan" />
      </section>

      {sisaLapor > 0 || kpi.perlu_dilengkapi > 0 ? (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm text-muted">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
          <span>
            Realisasi dihitung dari proyek yang sudah dilaporkan ({kpi.berlaporan} dari {kpi.aktif} aktif); target dari proyek yang punya jadwal ({kpi.bertarget}).
            {kpi.perlu_dilengkapi > 0 ? <> {kpi.perlu_dilengkapi} proyek aktif belum punya tanggal mulai atau tanggal selesai/BAST, sehingga belum bisa diberi target — <Link className="font-semibold text-brand-700 underline" href={drillHref("/proyek", p, { lengkapi: "1" })}>lengkapi tanggalnya</Link>.</> : null}
          </span>
        </p>
      ) : null}

      <section aria-label="Perlu tindakan segera" className="mt-4">
        <Card className={kpi.critical > 0 ? "border-crit/40" : ""}>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2">{kpi.critical > 0 ? <AlertOctagon className="h-4 w-4 text-crit" aria-hidden /> : <CheckCircle2 className="h-4 w-4 text-ok" aria-hidden />}Perlu tindakan segera ({kpi.critical})</CardTitle>
            <div className="flex items-center gap-3 text-xs"><span className="text-muted">Kendala terbuka: <b className="tabular">{kpi.kendala_terbuka}</b></span>
              {kpi.critical > 0 ? <Link href={drillHref("/proyek", p, { health: "critical", sort: "deviasi_asc" })} className="inline-flex items-center gap-1 font-semibold text-brand-700">Lihat semua<ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link> : null}</div>
          </CardHeader>
          <CardContent className="pt-2">
            {data.aksi.length === 0 ? <p className="text-sm text-muted">Tidak ada proyek berstatus Critical pada filter ini.</p> : (
              <ul className="divide-y divide-line">
                {data.aksi.map((a) => (
                  <li key={a.id}>
                    <Link href={`/proyek/${a.id}`} className="block py-2 hover:bg-canvas">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0"><div className="truncate text-sm font-semibold">{a.nama}</div><div className="truncate text-xs text-muted">{a.kode} · {[a.wilayah, a.pic_teknik].filter(Boolean).join(" · ") || "—"}</div></div>
                        <div className="shrink-0 text-right text-xs tabular"><div className="font-bold text-crit">{poin(a.deviasi)}</div><div className="text-muted">{persen(a.aktual)} / {persen(a.target)}</div></div>
                      </div>
                      {a.alasan.length > 0 ? <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted">{a.alasan.map((x, i) => <li key={i}>{x}</li>)}</ul> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Kurva S portofolio: target vs aktual</CardTitle></CardHeader>
          <CardContent className="pt-2">
            <CurveChart points={data.series} todayWeek={currentWeek()} label="Kurva S portofolio: target dan aktual per minggu" />
            <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-muted">Lihat data grafik</summary>
              <div className="mt-1 max-h-56 overflow-auto"><table className="w-full text-xs tabular"><thead className="text-left text-muted"><tr><th>Minggu</th><th className="text-right">Target</th><th className="text-right">Aktual</th><th className="text-right">Proyek (target/aktual)</th></tr></thead>
                <tbody>{data.series.map((s) => <tr key={s.minggu}><td>{s.minggu}</td><td className="text-right">{persen(s.target)}</td><td className="text-right">{persen(s.aktual)}</td><td className="text-right">{s.n_target}/{s.n_aktual}</td></tr>)}</tbody></table></div>
            </details>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Komposisi kesehatan proyek</CardTitle></CardHeader>
          <CardContent className="pt-2"><StatusDonut onTrack={kpi.on_track} warning={kpi.warning} critical={kpi.critical} belumLapor={kpi.belum_lapor} /></CardContent>
        </Card>
        <Card className="lg:col-span-3">
          <CardHeader><CardTitle>Perkembangan progres bulanan</CardTitle></CardHeader>
          <CardContent className="pt-2"><MonthlyBars data={monthly} /></CardContent>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Peringkat progres tertinggi</CardTitle></CardHeader><CardContent className="pt-2"><RankList rows={data.ranking_progres} mode="progres" /></CardContent></Card>
        <Card><CardHeader><CardTitle>Keterlambatan terbesar (deviasi)</CardTitle></CardHeader><CardContent className="pt-2"><RankList rows={data.ranking_deviasi} mode="deviasi" /></CardContent></Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Kinerja per kelompok</CardTitle>
          <div className="mt-2 flex gap-1 overflow-x-auto" role="tablist" aria-label="Kelompokkan menurut">
            {(Object.keys(GRUP_LABEL) as GrupBy[]).map((g) => (
              <Link key={g} href={dashHref(p, { grup: g })} role="tab" aria-selected={p.grup === g}
                className={cn("min-h-10 whitespace-nowrap rounded-full border px-3 py-2 text-xs font-semibold", p.grup === g ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white text-navy-900")}>{GRUP_LABEL[g]}</Link>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3 pt-3">
          {p.grup === "pm" ? <p className="text-xs text-muted">Diurutkan menurut jumlah proyek Critical terbanyak (yang perlu perhatian lebih dulu).</p> : null}
          <GroupBars rows={grup} />
          {grup.length > 0 ? <GroupTable rows={grup} /> : <p className="text-sm text-muted">Belum ada data.</p>}
        </CardContent>
      </Card>
    </>
  );
}
