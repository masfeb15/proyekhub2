import { fmtCell } from "@/lib/reports/format";
import { alignOf, type ReportData } from "@/lib/reports/types";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CurveChart } from "@/components/dashboard/charts";

const PREVIEW_ROWS = 15;
const TONE = { ok: "text-ok", warn: "text-warn", crit: "text-crit" } as const;

/** Pratinjau laporan: isinya persis sama dengan yang diekspor (model data yang sama), dibatasi 15 baris per bagian. */
export function ReportPreview({ report }: { report: ReportData }) {
  return (
    <div className="space-y-4">
      {report.kpi && report.kpi.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {report.kpi.map((k) => (
            <Card key={k.label}><CardContent className="p-3"><div className="text-xs text-muted">{k.label}</div><div className={cn("text-xl font-bold tabular", k.tone && TONE[k.tone])}>{k.value}</div></CardContent></Card>
          ))}
        </div>
      ) : null}
      {report.chart && report.chart.points.length > 0 ? (
        <Card><CardHeader><CardTitle>{report.chart.judul}</CardTitle></CardHeader><CardContent className="pt-2">
          <CurveChart points={report.chart.points.map((p, i) => ({ minggu: String(i), target: p.target, aktual: p.aktual }))} label={report.chart.judul} height={240} />
        </CardContent></Card>
      ) : null}
      {report.sections.map((s) => (
        <Card key={s.id} className="overflow-hidden">
          <CardHeader><CardTitle>{s.heading} <span className="text-sm font-normal text-muted">· {s.rows.length} baris</span></CardTitle>{s.note ? <p className="mt-1 text-xs text-muted">{s.note}</p> : null}</CardHeader>
          <CardContent className="overflow-x-auto p-0 pt-2">
            {s.rows.length === 0 ? <p className="px-4 pb-4 text-sm text-muted">{s.emptyText ?? "Tidak ada data."}</p> : (
              <table className="w-full min-w-[40rem] text-left text-xs">
                <thead className="border-y border-line bg-canvas text-muted">
                  <tr>{s.columns.map((c) => <th key={c.key} className={cn("px-3 py-1.5 font-semibold", alignOf(c) === "right" && "text-right", alignOf(c) === "center" && "text-center")}>{c.label}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {s.rows.slice(0, PREVIEW_ROWS).map((r, i) => (
                    <tr key={i}>
                      {s.columns.map((c) => {
                        const v = r[c.key] ?? null;
                        return <td key={c.key} className={cn("px-3 py-1.5", alignOf(c) === "right" && "text-right tabular", typeof v === "number" && v < 0 && (c.fmt === "poin" || c.key.includes("deviasi")) && "font-semibold text-crit")}>{fmtCell(v, c.fmt)}</td>;
                      })}
                    </tr>
                  ))}
                  {s.totals ? (
                    <tr className="bg-canvas font-semibold">{s.columns.map((c, i) => <td key={c.key} className={cn("px-3 py-1.5", alignOf(c) === "right" && "text-right tabular")}>{fmtCell(s.totals![c.key] ?? (i === 0 ? "Total" : null), c.fmt)}</td>)}</tr>
                  ) : null}
                </tbody>
              </table>
            )}
            {s.rows.length > PREVIEW_ROWS ? <p className="px-4 py-2 text-xs text-muted">Menampilkan {PREVIEW_ROWS} dari {s.rows.length} baris. Unduh Excel atau CSV untuk data lengkap.</p> : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
