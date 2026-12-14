import Link from "next/link";
import { persen, poin, tanggal } from "@/lib/format";
import { MEP_LABEL, type MepCategory } from "@/lib/import/rab";
import { currentWeek } from "@/lib/catat/week";
import type { BreakdownData, SCurveData } from "@/lib/projects/analysis";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CurveChart } from "@/components/dashboard/charts";

function Bar({ value, tone = "brand" }: { value: number; tone?: "brand" | "muted" }) {
  return <div className="h-2.5 overflow-hidden rounded-full bg-line" aria-hidden><div className={cn("h-full rounded-full", tone === "brand" ? "bg-brand-600" : "bg-slate-400")} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} /></div>;
}

export function SCurveTab({ data, projectId }: { data: SCurveData; projectId: number }) {
  const noDates = !data.dates.tgl_mulai || !(data.dates.target_selesai || data.dates.tgl_bast);
  return (
    <div className="space-y-4">
      {noDates ? (
        <p className="rounded-lg border border-amber-600/40 bg-amber-50 px-3 py-2 text-sm font-medium text-warn">
          Target belum dapat dibuat karena tanggal mulai dan target selesai belum lengkap. <Link className="underline" href={`/proyek/${projectId}/ubah`}>Lengkapi tanggal</Link>.
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Aktual terbaru", data.latest ? persen(data.latest.aktual, 2) : "—"],
          ["Target (minggu itu)", data.latest ? persen(data.latest.target) : "—"],
          ["Deviasi", data.latest ? poin(data.latest.deviasi) : "—"],
          ["Laporan terakhir", data.latest ? tanggal(data.latest.minggu) : "belum ada"],
        ].map(([l, v]) => <Card key={l}><CardContent className="p-3"><div className="text-xs text-muted">{l}</div><div className={cn("text-lg font-bold tabular", l === "Deviasi" && (data.latest?.deviasi ?? 0) < 0 && "text-crit")}>{v}</div></CardContent></Card>)}
      </div>
      <Card>
        <CardHeader><CardTitle>Kurva S: target vs aktual</CardTitle></CardHeader>
        <CardContent className="pt-2">
          <CurveChart points={data.points} todayWeek={currentWeek()} height={300} label="Kurva S proyek: target dan aktual per minggu" />
          <p className="mt-2 text-xs text-muted">
            Target dihitung otomatis dari hari kerja (Senin-Sabtu, tanpa libur nasional): kumulatif 10% → 30% → 60% → 100% pada empat fase sama panjang.
            {data.manualTargets > 0 ? ` ${data.manualTargets} dari ${data.totalTargets} minggu telah diubah manual.` : ""}
          </p>
          <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-muted">Lihat data grafik</summary>
            <div className="mt-1 max-h-56 overflow-auto"><table className="w-full text-xs tabular"><thead className="text-left text-muted"><tr><th>Minggu</th><th className="text-right">Target</th><th className="text-right">Aktual</th></tr></thead>
              <tbody>{data.points.map((p) => <tr key={p.minggu}><td>{p.minggu}</td><td className="text-right">{persen(p.target)}</td><td className="text-right">{persen(p.aktual)}</td></tr>)}</tbody></table></div>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}

export function BreakdownTab({ data, projectId }: { data: BreakdownData; projectId: number }) {
  if (!data.latest) {
    return <Card><CardContent className="space-y-1 text-sm"><p className="font-semibold">Belum ada laporan progres.</p><p className="text-muted">Rincian per kategori dan per bagian muncul setelah laporan mingguan pertama dikirim. <Link className="font-semibold text-brand-700 underline" href={`/catat/${projectId}`}>Catat progres</Link>.</p></CardContent></Card>;
  }
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>Progres per kategori MEP <span className="font-normal text-muted">· laporan {tanggal(data.latest.minggu)}</span></CardTitle></CardHeader>
        <CardContent className="space-y-3 pt-2">
          {data.categories.length === 0 ? <p className="text-sm text-muted">Tidak ada data kategori.</p> : data.categories.map((c) => (
            <div key={c.kategori}>
              <div className="flex items-baseline justify-between text-sm"><span className="font-medium">{MEP_LABEL[c.kategori as MepCategory] ?? c.kategori}</span><span className="tabular">{persen(c.progres, 1)} <span className="text-xs text-muted">· bobot {persen(c.bobot, 1)} · kontribusi {persen(c.kontribusi, 2)}</span></span></div>
              <Bar value={c.progres} />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Progres per bagian RAB</CardTitle></CardHeader>
        <CardContent className="space-y-3 pt-2">
          {data.sections.map((s) => (
            <div key={s.id}>
              <div className="flex items-baseline justify-between gap-2 text-sm"><span className="min-w-0 truncate font-medium">{s.nomor}. {s.nama}</span><span className="shrink-0 tabular">{persen(s.progres, 1)} <span className="text-xs text-muted">· bobot {persen(s.bobot, 1)}</span></span></div>
              <Bar value={s.progres} />
            </div>
          ))}
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle>Item dengan sisa bobot terbesar</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto pt-2">
          <p className="mb-2 text-xs text-muted">Sisa bobot = bobot × (100% − persen). Item teratas paling menentukan sisa pekerjaan.</p>
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead className="border-b border-line text-xs text-muted"><tr><th className="py-1.5 font-semibold">Kode</th><th className="py-1.5 font-semibold">Uraian</th><th className="py-1.5 text-right font-semibold">Persen</th><th className="py-1.5 text-right font-semibold">Bobot</th><th className="py-1.5 text-right font-semibold">Sisa bobot</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.tertinggal.map((i) => <tr key={i.kode}><td className="py-1.5 tabular text-muted">{i.kode}</td><td className="py-1.5">{i.uraian}</td><td className="py-1.5 text-right tabular">{persen(i.persen, 0)}</td><td className="py-1.5 text-right tabular">{persen(i.bobot, 2)}</td><td className="py-1.5 text-right font-medium tabular">{persen(i.sisa, 2)}</td></tr>)}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
