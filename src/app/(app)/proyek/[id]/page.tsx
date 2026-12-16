import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canWrite } from "@/lib/types";
import { getLegacyLogs, getProjectDetail, getRecentReports, type ProjectDetail, type RecentReport } from "@/lib/projects/queries";
import { persen, poin, rupiah, tanggal } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HealthBadge } from "@/components/ui/badge";
import { ConfirmSubmit } from "@/components/confirm-button";
import { LifecycleBadge, SmallTag } from "@/components/projects/badges";
import { deleteProject } from "../actions";
import { getRabOverview } from "@/lib/rab/queries";
import { getBreakdown, getSCurve } from "@/lib/projects/analysis";
import { BreakdownTab, SCurveTab } from "@/components/projects/analysis-tabs";
import { getSchedule } from "@/lib/schedule/queries";
import { ScheduleTab } from "@/components/schedule/schedule-tab";
import { RabTab } from "@/components/rab/rab-tab";

export const metadata: Metadata = { title: "Detail proyek" };
export const dynamic = "force-dynamic";

const TABS = [
  { key: "ringkasan", label: "Ringkasan" },
  { key: "kurva", label: "Kurva S" },
  { key: "progres", label: "Progres" },
  { key: "jadwal", label: "Jadwal" },
  { key: "rab", label: "RAB" },
  { key: "riwayat", label: "Riwayat lama" },
] as const;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-2 text-sm last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{children ?? "—"}</dd>
    </div>
  );
}

function Ringkasan({ d, reports }: { d: ProjectDetail; reports: RecentReport[] }) {
  const v = d.view;
  const r = d.raw as Record<string, number | string | null>;
  const kontrak = Number(r.nilai_kontrak ?? 0);
  const tertagih = r.tertagih === null || r.tertagih === undefined ? null : Number(r.tertagih);
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>Informasi proyek</CardTitle></CardHeader>
        <CardContent className="pt-1">
          <dl>
            <Row label="Kode">{v.kode} {v.kode_sementara ? <SmallTag tone="warn">sementara</SmallTag> : null}</Row>
            <Row label="No. SPI">{v.kode_spi}</Row>
            <Row label="Pekerjaan / paket">{v.nama_pekerjaan}</Row>
            <Row label="Lokasi">{r.lokasi as string}</Row>
            <Row label="Wilayah · Area">{[v.wilayah, v.area].filter(Boolean).join(" · ") || null}</Row>
            <Row label="Jenis · Kategori">{[v.jenis, v.kategori_usaha].filter(Boolean).join(" · ") || null}</Row>
            <Row label="Project Manager (PIC Teknik)">{v.pic_teknik}</Row>
            <Row label="PIC Sales">{r.pic_sales as string}</Row>
            <Row label="Korwil Teknik">{r.korwil_teknik as string}</Row>
            <Row label="Tahun kontrak">{v.tahun_kontrak}</Row>
          </dl>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>Jadwal dan progres</CardTitle></CardHeader>
          <CardContent className="pt-1">
            <dl>
              <Row label="Tanggal mulai">{tanggal(v.tgl_mulai)}</Row>
              <Row label="Target selesai">{tanggal(v.target_selesai)}</Row>
              <Row label="BA / BAST">{tanggal(v.tgl_bast)}</Row>
              <Row label="Progres aktual">{v.aktual !== null ? <span className="tabular">{persen(v.aktual)}</span> : "Belum ada laporan"}</Row>
              <Row label="Target">{v.target !== null ? <span className="tabular">{persen(v.target)}</span> : "—"}</Row>
              <Row label="Deviasi">{v.deviasi !== null ? <span className={cn("tabular", v.deviasi < 0 && "font-bold text-crit")}>{poin(v.deviasi)}</span> : "—"}</Row>
              <Row label="Progres sistem lama">{v.progres_legacy !== null ? persen(v.progres_legacy, 0) : null}</Row>
            </dl>
            {v.perlu_dilengkapi ? (
              <p className="mt-3 rounded-lg border border-amber-600/40 bg-amber-50 px-3 py-2 text-sm font-medium text-warn">
                Tanggal mulai dan target selesai belum lengkap, sehingga target progres otomatis dan alert tenggat belum aktif.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Nilai dan keuangan <span className="font-normal text-muted">(informasi)</span></CardTitle></CardHeader>
          <CardContent className="pt-1">
            <dl>
              <Row label="Nilai kontrak (sebelum PPN)"><span className="tabular">{rupiah(kontrak)}</span></Row>
              <Row label="HPP"><span className="tabular">{rupiah(r.nilai_hpp as number | null)}</span></Row>
              <Row label="Tertagih"><span className="tabular">{rupiah(tertagih)}</span></Row>
              <Row label="Sisa tagihan"><span className="tabular">{tertagih === null ? "—" : rupiah(kontrak - tertagih)}</span></Row>
              <Row label="% tertagih"><span className="tabular">{tertagih === null || kontrak <= 0 ? "—" : persen((tertagih / kontrak) * 100)}</span></Row>
              <Row label="Nilai retensi"><span className="tabular">{rupiah(r.nilai_retensi as number | null)}</span></Row>
              <Row label="Term payment">{r.term_payment as string}</Row>
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card className="lg:col-span-2">
        <CardHeader><CardTitle>Laporan progres mingguan terakhir</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto pt-2">
          {reports.length === 0 ? <p className="text-sm text-muted">Belum ada laporan progres.</p> : (
            <table className="w-full min-w-[30rem] text-left text-sm">
              <thead className="text-xs text-muted"><tr><th className="py-1 font-semibold">Minggu</th><th className="py-1 text-right font-semibold">Aktual</th><th className="py-1 text-right font-semibold">Dilaporkan saat itu</th><th className="py-1 text-right font-semibold">Target</th><th className="py-1 text-right font-semibold">Deviasi</th></tr></thead>
              <tbody className="divide-y divide-line">
                {reports.map((r) => (
                  <tr key={r.tanggal_minggu}>
                    <td className="py-1.5 tabular">{tanggal(r.tanggal_minggu)}</td>
                    <td className="py-1.5 text-right font-medium tabular">{persen(r.aktual_kumulatif, 2)}</td>
                    <td className="py-1.5 text-right tabular text-muted">{persen(r.reported_progress, 2)}</td>
                    <td className="py-1.5 text-right tabular">{persen(r.target_kumulatif)}</td>
                    <td className={cn("py-1.5 text-right tabular", r.deviasi !== null && r.deviasi < 0 && "font-bold text-crit")}>{poin(r.deviasi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Alert aktif ({d.alerts.length})</CardTitle></CardHeader>
        <CardContent className="pt-2">
          {d.alerts.length === 0 ? (
            <p className="text-sm text-muted">Tidak ada alert aktif.</p>
          ) : (
            <ul className="space-y-2">
              {d.alerts.map((a) => (
                <li key={a.id} className="flex items-start gap-2 text-sm">
                  <HealthBadge level={a.level === "critical" ? "critical" : "warning"} />
                  <div>
                    <div className="font-medium">{a.alert_rules?.nama ?? "Alert"}</div>
                    <div className="text-muted">{a.pesan}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Kendala terbuka ({d.issues.length})</CardTitle></CardHeader>
        <CardContent className="pt-2">
          {d.issues.length === 0 ? (
            <p className="text-sm text-muted">Tidak ada kendala terbuka.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {d.issues.map((i) => (
                <li key={i.note_id}>
                  <span className="font-medium">{i.judul}</span>{" "}
                  <SmallTag tone={i.prioritas === "tinggi" ? "warn" : "muted"}>{i.prioritas}</SmallTag>
                  <div className="text-xs text-muted">{tanggal(i.tanggal)} · {i.umur_hari} hari · {i.status}</div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

async function Riwayat({ id, page }: { id: number; page: number }) {
  const { rows, count } = await getLegacyLogs(id, page);
  const pages = Math.max(1, Math.ceil(count / 50));
  if (count === 0) {
    return <Card><CardContent className="text-sm text-muted">Tidak ada riwayat progres dari sistem lama untuk proyek ini.</CardContent></Card>;
  }
  return (
    <>
      <p className="mb-2 text-sm text-muted">Riwayat progres dan penagihan dari sistem lama ({count} baris). Data ini bersifat tingkat proyek dan tidak memengaruhi perhitungan progres sistem baru.</p>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="border-b border-line bg-canvas text-xs text-muted">
            <tr>
              <th className="px-3 py-2 font-semibold">Tanggal</th>
              <th className="px-3 py-2 font-semibold">Progres</th>
              <th className="px-3 py-2 font-semibold">Invoice</th>
              <th className="px-3 py-2 text-right font-semibold">Tagihan</th>
              <th className="px-3 py-2 font-semibold">Keterangan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((l) => (
              <tr key={l.id} className="align-top">
                <td className="px-3 py-2 tabular">{tanggal(l.tanggal)}</td>
                <td className="px-3 py-2 tabular">{l.pct_sebelum === null && l.pct_baru === null ? "—" : `${persen(l.pct_sebelum, 0)} → ${persen(l.pct_baru, 0)}`}</td>
                <td className="px-3 py-2">{l.no_invoice ?? "—"}</td>
                <td className="px-3 py-2 text-right tabular">{rupiah(l.tagihan)}</td>
                <td className="px-3 py-2 text-muted">{l.keterangan ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {pages > 1 ? (
        <nav className="mt-3 flex items-center justify-between" aria-label="Halaman riwayat">
          <Button asChild variant="outline" size="sm" className={page <= 1 ? "pointer-events-none opacity-40" : ""}>
            <Link href={`/proyek/${id}?tab=riwayat&page=${page - 1}`}><ChevronLeft className="h-4 w-4" aria-hidden />Sebelumnya</Link>
          </Button>
          <span className="text-xs text-muted tabular">halaman {page}/{pages}</span>
          <Button asChild variant="outline" size="sm" className={page >= pages ? "pointer-events-none opacity-40" : ""}>
            <Link href={`/proyek/${id}?tab=riwayat&page=${page + 1}`}>Berikutnya<ChevronRight className="h-4 w-4" aria-hidden /></Link>
          </Button>
        </nav>
      ) : null}
    </>
  );
}

export default async function ProyekDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { profile } = await requireProfile();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as (typeof TABS)[number]["key"]) : "ringkasan";
  const page = Math.max(1, Number(sp.page) || 1);

  const d = await getProjectDetail(id);
  if (!d) notFound();
  const v = d.view;
  const hapusGagal = sp.galat === "hapus";

  return (
    <>
      <Link href="/proyek" className="mb-2 inline-flex min-h-9 items-center gap-1 text-sm text-muted hover:text-navy-900">
        <ChevronLeft className="h-4 w-4" aria-hidden />Daftar proyek
      </Link>
      <PageHeader
        title={v.nama}
        description={`${v.kode}${v.nama_pekerjaan ? ` · ${v.nama_pekerjaan}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {v.health_status ? <HealthBadge level={v.health_status} /> : null}
            <LifecycleBadge status={v.lifecycle_status} retensi={v.retensi_status} />
            {canWrite(profile.role) ? (
              <Button asChild size="sm"><Link href={`/catat/${id}`}>Catat</Link></Button>
            ) : null}
            {canWrite(profile.role) ? (
              <Button asChild variant="outline" size="sm"><Link href={`/proyek/${id}/ubah`}><Pencil className="h-4 w-4" aria-hidden />Ubah</Link></Button>
            ) : null}
            {profile.role === "admin" ? (
              <form action={deleteProject.bind(null, id)}>
                <ConfirmSubmit variant="destructive" size="sm" message={`Hapus proyek ${v.kode} beserta seluruh data terkait (RAB, progres, catatan)? Tindakan ini tidak dapat dibatalkan.`}>
                  <Trash2 className="h-4 w-4" aria-hidden />Hapus
                </ConfirmSubmit>
              </form>
            ) : null}
          </div>
        }
      />
      {hapusGagal ? <p role="alert" className="mb-3 rounded-lg border border-red-600/40 bg-red-50 px-3 py-2 text-sm font-medium text-crit">Proyek tidak dapat dihapus. Coba lagi atau hubungi admin.</p> : null}

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-line" role="tablist" aria-label="Bagian proyek">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "ringkasan" ? `/proyek/${id}` : `/proyek/${id}?tab=${t.key}`}
            role="tab"
            aria-selected={tab === t.key}
            className={cn("min-h-11 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold", tab === t.key ? "border-brand-600 text-navy-900" : "border-transparent text-muted hover:text-navy-900")}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "ringkasan" ? <Ringkasan d={d} reports={await getRecentReports(id)} /> : null}
      {tab === "kurva" ? <SCurveTab data={await getSCurve(id)} projectId={id} /> : null}
      {tab === "progres" ? <BreakdownTab data={await getBreakdown(id)} projectId={id} /> : null}
      {tab === "jadwal" ? (
        <ScheduleTab
          data={await getSchedule(id)}
          projectId={id}
          canEdit={canWrite(profile.role)}
          pesan={typeof sp.jadwal_pesan === "string" ? sp.jadwal_pesan : undefined}
          galat={typeof sp.jadwal_galat === "string" ? sp.jadwal_galat : undefined}
        />
      ) : null}
      {tab === "rab" ? (
        <RabTab
          projectId={id}
          rab={await getRabOverview(id, Number(sp.versi) > 0 ? Number(sp.versi) : null)}
          canEdit={canWrite(profile.role)}
          pesan={typeof sp.rab_pesan === "string" ? sp.rab_pesan : undefined}
          galat={typeof sp.rab_galat === "string" ? sp.rab_galat : undefined}
          kontrak={Number((d.raw as Record<string, unknown>).nilai_kontrak ?? 0)}
        />
      ) : null}
      {tab === "riwayat" ? <Riwayat id={id} page={page} /> : null}
    </>
  );
}
