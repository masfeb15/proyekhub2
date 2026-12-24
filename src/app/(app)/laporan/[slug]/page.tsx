import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, Download, FileSpreadsheet, FileText } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canAccess } from "@/lib/nav";
import { weekLabel, weekOptions, todayIso } from "@/lib/catat/week";
import { reportBySlug } from "@/lib/reports/catalog";
import { buildReport } from "@/lib/reports/builders";
import { makeReportCtx } from "@/lib/reports/context";
import { toQuery } from "@/lib/reports/params";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ReportPreview } from "@/components/reports/report-preview";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const def = reportBySlug((await params).slug);
  return { title: def ? def.nama : "Laporan" };
}

const TAHUN = Array.from({ length: 9 }, (_, i) => 2027 - i);
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1"><span className="text-xs font-medium text-muted">{label}</span>{children}</label>;
}

export default async function LaporanJenisPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { profile } = await requireProfile();
  if (!canAccess(profile.role, "/laporan")) redirect("/");
  const def = reportBySlug((await params).slug);
  if (!def) notFound();
  const sp = await searchParams;
  const { ctx, options } = await makeReportCtx(profile.nama, sp);
  const p = ctx.p;

  let report = null, error = "";
  try { report = await buildReport(def.slug, ctx); } catch (e) { error = e instanceof Error ? e.message : "kesalahan tidak dikenal"; }

  const q = toQuery(p);
  const dl = (format: string, bagian?: string) => `/laporan/${def.slug}/unduh?${q}&format=${format}${bagian ? `&bagian=${bagian}` : ""}`;
  const weeks = weekOptions(new Date(), 12);

  return (
    <>
      <Link href="/laporan" className="mb-2 inline-flex min-h-9 items-center gap-1 text-sm text-muted hover:text-navy-900"><ChevronLeft className="h-4 w-4" aria-hidden />Semua laporan</Link>
      <PageHeader title={def.nama} description={def.ringkas} />

      <form method="get" className="mb-4 rounded-xl border border-line bg-white p-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {def.periode === "tanggal" ? <Field label="Tanggal"><Input type="date" name="tanggal" defaultValue={p.tanggal} max={todayIso()} /></Field> : null}
          {def.periode === "minggu" ? (
            <Field label="Minggu (Senin–Sabtu)"><Select name="minggu" defaultValue={p.minggu}>{[...new Set([p.minggu, ...weeks])].sort().reverse().map((w) => <option key={w} value={w}>{weekLabel(w)}</option>)}</Select></Field>
          ) : null}
          {def.periode === "bulan" ? <Field label="Bulan"><Input type="month" name="bulan" defaultValue={p.bulan} max={todayIso().slice(0, 7)} /></Field> : null}
          <Field label="Wilayah"><Select name="wilayah" defaultValue={p.wilayah ?? ""}><option value="">Semua</option>{options.regions.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}</Select></Field>
          <Field label="Area"><Select name="area" defaultValue={p.area ?? ""}><option value="">Semua</option>{options.areas.map((o) => <option key={o.id} value={o.id}>{o.wilayah ? `${o.wilayah} · ` : ""}{o.nama}</option>)}</Select></Field>
          <Field label="Project Manager"><Select name="pm" defaultValue={p.pm ?? ""}><option value="">Semua</option>{options.pms.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}</Select></Field>
          <Field label="Jenis proyek"><Select name="jenis" defaultValue={p.jenis ?? ""}><option value="">Semua</option>{options.types.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}</Select></Field>
          <Field label="Tahun kontrak"><Select name="tahun" defaultValue={p.tahun ?? ""}><option value="">Semua</option>{TAHUN.map((y) => <option key={y} value={y}>{y}</option>)}</Select></Field>
          <Field label="Status proyek">
            <Select name="status" defaultValue={p.status}>
              <option value="aktif">Aktif (Planning + In Progress)</option><option value="semua">Semua</option><option value="in_progress">In Progress</option><option value="planning">Planning</option><option value="completed">Completed</option><option value="retensi">Dalam masa retensi</option><option value="cancelled">Cancelled</option>
            </Select>
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap gap-2"><Button type="submit" variant="navy">Tampilkan pratinjau</Button><Button asChild variant="outline"><Link href={`/laporan/${def.slug}`}>Atur ulang</Link></Button></div>
      </form>

      {error ? <Card><CardContent className="text-sm font-medium text-crit">Laporan tidak dapat dibuat: {error}. Pastikan migrasi 0016 sudah dijalankan.</CardContent></Card> : report ? (
        <>
          <Card className="mb-4"><CardContent className="flex flex-wrap items-center gap-2 p-3">
            <span className="mr-1 text-sm font-semibold">Unduh:</span>
            <Button asChild size="sm"><a href={dl("xlsx")} download><FileSpreadsheet className="h-4 w-4" aria-hidden />Excel</a></Button>
            <Button asChild size="sm" variant="outline"><a href={dl("pdf")} download><FileText className="h-4 w-4" aria-hidden />PDF</a></Button>
            {report.sections.length > 1 ? (
              <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">CSV:
                {report.sections.map((s) => <Button key={s.id} asChild size="sm" variant="outline"><a href={dl("csv", s.id)} download><Download className="h-3.5 w-3.5" aria-hidden />{s.heading}</a></Button>)}
              </span>
            ) : <Button asChild size="sm" variant="outline"><a href={dl("csv")} download><Download className="h-4 w-4" aria-hidden />CSV</a></Button>}
            <span className="ml-auto text-xs text-muted">Dibuat {report.dibuat}</span>
          </CardContent></Card>
          <ReportPreview report={report} />
        </>
      ) : null}
    </>
  );
}
