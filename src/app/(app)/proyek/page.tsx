import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canWrite } from "@/lib/types";
import { PAGE_SIZE, listHref, parseListParams } from "@/lib/projects/params";
import { getFilterOptions, listProjects, type ProjectListRow } from "@/lib/projects/queries";
import { persen, poin, rupiahRingkas, tanggal } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HealthBadge } from "@/components/ui/badge";
import { LifecycleBadge, SmallTag } from "@/components/projects/badges";
import { ProjectFilters } from "@/components/projects/filters";

export const metadata: Metadata = { title: "Proyek" };
export const dynamic = "force-dynamic";

function ProgressCell({ p }: { p: ProjectListRow }) {
  if (p.aktual !== null) {
    return (
      <div className="tabular">
        <div className="font-semibold">{persen(p.aktual)}</div>
        <div className="text-xs text-muted">
          target {persen(p.target)}
          {p.deviasi !== null ? <span className={p.deviasi < 0 ? "font-semibold text-crit" : "text-ok"}> · {poin(p.deviasi)}</span> : null}
        </div>
      </div>
    );
  }
  if (p.progres_legacy !== null) {
    return (
      <div className="tabular">
        <div className="font-semibold text-muted">{persen(p.progres_legacy, 0)}</div>
        <div className="text-xs text-muted">sistem lama</div>
      </div>
    );
  }
  return <span className="text-muted">—</span>;
}

function DateCell({ p }: { p: ProjectListRow }) {
  return (
    <div className="text-xs">
      {p.tgl_bast ? <div>BAST {tanggal(p.tgl_bast)}</div> : p.target_selesai ? <div>Target {tanggal(p.target_selesai)}</div> : <div className="text-muted">—</div>}
      {p.perlu_dilengkapi ? <SmallTag tone="warn">Lengkapi tanggal</SmallTag> : null}
    </div>
  );
}

function Health({ p }: { p: ProjectListRow }) {
  if (!p.health_status) return <span className="text-muted">—</span>;
  return <HealthBadge level={p.health_status} />;
}

export default async function ProyekPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { profile } = await requireProfile();
  const f = parseListParams(await searchParams);
  const [{ rows, count, error }, opts] = await Promise.all([listProjects(f), getFilterOptions()]);
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const from = count === 0 ? 0 : (f.page - 1) * PAGE_SIZE + 1;
  const to = Math.min(count, f.page * PAGE_SIZE);

  return (
    <>
      <PageHeader
        title="Proyek"
        description={error ? undefined : `${new Intl.NumberFormat("id-ID").format(count)} proyek`}
        actions={
          canWrite(profile.role) ? (
            <Button asChild>
              <Link href="/proyek/baru"><Plus className="h-4 w-4" aria-hidden />Proyek baru</Link>
            </Button>
          ) : undefined
        }
      />
      <ProjectFilters f={f} opts={opts} resetHref="/proyek" />

      {error ? (
        <Card className="p-4 text-sm font-medium text-crit">Daftar proyek tidak dapat dimuat: {error}</Card>
      ) : rows.length === 0 ? (
        <Card className="p-6 text-center">
          <p className="font-semibold">Tidak ada proyek yang cocok</p>
          <p className="mt-1 text-sm text-muted">Ubah kata kunci atau filter. Untuk melihat proyek yang sudah selesai, pilih status &ldquo;Semua&rdquo;.</p>
          <div className="mt-3 flex justify-center gap-2">
            <Button asChild variant="outline"><Link href={listHref("/proyek", f, { status: "semua", page: 1 })}>Tampilkan semua status</Link></Button>
          </div>
        </Card>
      ) : (
        <>
          {/* Desktop/tablet: tabel */}
          <Card className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[56rem] text-left text-sm">
              <thead className="border-b border-line bg-canvas text-xs text-muted">
                <tr>
                  <th className="px-3 py-2 font-semibold">Kode</th>
                  <th className="px-3 py-2 font-semibold">Proyek</th>
                  <th className="px-3 py-2 font-semibold">Wilayah · PM</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Progres</th>
                  <th className="px-3 py-2 font-semibold">Tenggat</th>
                  <th className="px-3 py-2 font-semibold">Kesehatan</th>
                  <th className="px-3 py-2 text-right font-semibold">Kontrak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((p) => (
                  <tr key={p.id} className="align-top hover:bg-canvas">
                    <td className="px-3 py-2.5 tabular">
                      <Link href={`/proyek/${p.id}`} className="font-semibold text-navy-900 hover:underline">{p.kode}</Link>
                      {p.kode_sementara ? <div><SmallTag tone="warn">kode sementara</SmallTag></div> : null}
                    </td>
                    <td className="max-w-xs px-3 py-2.5">
                      <Link href={`/proyek/${p.id}`} className="font-medium hover:underline">{p.nama}</Link>
                      <div className="text-xs text-muted">{[p.nama_pekerjaan, p.kode_spi, p.jenis].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div>{[p.wilayah, p.area].filter(Boolean).join(" · ") || "—"}</div>
                      <div className="text-muted">{p.pic_teknik ?? "—"}</div>
                    </td>
                    <td className="px-3 py-2.5"><LifecycleBadge status={p.lifecycle_status} retensi={p.retensi_status} /></td>
                    <td className="px-3 py-2.5"><ProgressCell p={p} /></td>
                    <td className="px-3 py-2.5"><DateCell p={p} /></td>
                    <td className="px-3 py-2.5"><Health p={p} /></td>
                    <td className="px-3 py-2.5 text-right tabular">{rupiahRingkas(p.nilai_kontrak)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* HP: kartu */}
          <ul className="space-y-3 md:hidden">
            {rows.map((p) => (
              <li key={p.id}>
                <Link href={`/proyek/${p.id}`} className="block rounded-xl border border-line bg-white p-3 active:bg-canvas">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-muted tabular">
                        {p.kode} {p.kode_sementara ? <SmallTag tone="warn">sementara</SmallTag> : null}
                      </div>
                      <div className="font-semibold leading-snug">{p.nama}</div>
                      <div className="text-xs text-muted">{[p.nama_pekerjaan, p.jenis].filter(Boolean).join(" · ")}</div>
                    </div>
                    <Health p={p} />
                  </div>
                  <div className="mt-2 text-xs text-muted">{[p.wilayah, p.area, p.pic_teknik].filter(Boolean).join(" · ") || "—"}</div>
                  <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
                    <LifecycleBadge status={p.lifecycle_status} retensi={p.retensi_status} />
                    <ProgressCell p={p} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <DateCell p={p} />
                    <span className="text-xs font-semibold tabular">{rupiahRingkas(p.nilai_kontrak)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          <nav className="mt-4 flex items-center justify-between gap-2" aria-label="Halaman">
            <Button asChild variant="outline" size="sm" className={f.page <= 1 ? "pointer-events-none opacity-40" : ""}>
              <Link href={listHref("/proyek", f, { page: f.page - 1 })} aria-disabled={f.page <= 1}><ChevronLeft className="h-4 w-4" aria-hidden />Sebelumnya</Link>
            </Button>
            <span className="text-xs text-muted tabular">{from}-{to} dari {count} · halaman {f.page}/{pages}</span>
            <Button asChild variant="outline" size="sm" className={f.page >= pages ? "pointer-events-none opacity-40" : ""}>
              <Link href={listHref("/proyek", f, { page: f.page + 1 })} aria-disabled={f.page >= pages}>Berikutnya<ChevronRight className="h-4 w-4" aria-hidden /></Link>
            </Button>
          </nav>
        </>
      )}
    </>
  );
}
