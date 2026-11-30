import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertOctagon, Camera, ChevronLeft, ClipboardList, StickyNote } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canWrite } from "@/lib/types";
import { getCatatHub } from "@/lib/catat/queries";
import { currentWeek, weekLabel } from "@/lib/catat/week";
import { persen, poin, tanggal } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DraftBadges } from "@/components/catat/draft-badges";
import { IssueList } from "@/components/catat/issue-list";
import { SignedImage } from "@/components/catat/signed-image";

export const metadata: Metadata = { title: "Catat proyek" };
export const dynamic = "force-dynamic";

export default async function CatatProyekPage({ params }: { params: Promise<{ id: string }> }) {
  const { profile } = await requireProfile();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  if (!canWrite(profile.role)) redirect(`/proyek/${id}`);
  const hub = await getCatatHub(id);
  if (!hub) notFound();
  const p = hub.project as { kode: string; nama: string; nama_pekerjaan: string | null; aktual: number | null; target: number | null; deviasi: number | null; progres_legacy: number | null };
  const tiles = [
    { href: `/catat/${id}/progres`, icon: ClipboardList, title: "Progres mingguan", desc: hub.hasRab ? (hub.reported ? "Sudah dilaporkan minggu ini; dapat diperbarui" : "Belum dilaporkan minggu ini") : "RAB aktif belum ada", disabled: !hub.hasRab },
    { href: `/catat/${id}/catatan`, icon: StickyNote, title: "Catatan lapangan", desc: "Catat kondisi dan kegiatan" },
    { href: `/catat/${id}/kendala`, icon: AlertOctagon, title: "Kendala", desc: "Laporkan hambatan di lapangan" },
    { href: `/catat/${id}/foto`, icon: Camera, title: "Foto", desc: "Ambil foto bukti progres" },
  ];
  return (
    <>
      <Link href="/catat" className="mb-2 inline-flex min-h-9 items-center gap-1 text-sm text-muted hover:text-navy-900"><ChevronLeft className="h-4 w-4" aria-hidden />Pilih proyek</Link>
      <PageHeader title={p.nama} description={`${p.kode}${p.nama_pekerjaan ? ` · ${p.nama_pekerjaan}` : ""}`} />
      <p className="mb-3 text-sm text-muted">{weekLabel(currentWeek())}{p.aktual !== null ? ` · progres ${persen(p.aktual)}${p.target !== null ? ` · target ${persen(p.target)}` : ""}${p.deviasi !== null ? ` (${poin(p.deviasi)})` : ""}` : p.progres_legacy !== null ? ` · progres sistem lama ${persen(p.progres_legacy, 0)}` : ""}</p>
      <div className="mb-3"><DraftBadges projectId={id} /></div>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {tiles.map(({ href, icon: Icon, title, desc, disabled }) => (
          disabled ? (
            <div key={title} className="flex min-h-20 items-center gap-3 rounded-xl border border-line bg-slate-50 p-4 text-muted"><Icon className="h-7 w-7" aria-hidden /><div><div className="font-bold">{title}</div><div className="text-sm">{desc}. <Link className="underline" href={`/proyek/${id}?tab=rab`}>Buka tab RAB</Link></div></div></div>
          ) : (
            <Link key={title} href={href} className="flex min-h-20 items-center gap-3 rounded-xl border border-line bg-white p-4 active:bg-canvas"><Icon className="h-7 w-7 text-brand-600" aria-hidden /><div><div className="font-bold">{title}</div><div className="text-sm text-muted">{desc}</div></div></Link>
          )
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Kendala terbuka ({hub.issues.length})</CardTitle></CardHeader><CardContent className="pt-2"><IssueList issues={hub.issues as never} canEdit /></CardContent></Card>
        <Card><CardHeader><CardTitle>Catatan terakhir</CardTitle></CardHeader><CardContent className="pt-2">
          {hub.notes.length === 0 ? <p className="text-sm text-muted">Belum ada catatan.</p> : <ul className="space-y-2 text-sm">{hub.notes.map((n: { id: number; tanggal: string; judul: string; isi: string | null }) => <li key={n.id}><span className="font-medium">{n.judul}</span><div className="text-xs text-muted">{tanggal(n.tanggal)}{n.isi ? ` · ${n.isi.slice(0, 80)}${n.isi.length > 80 ? "…" : ""}` : ""}</div></li>)}</ul>}
        </CardContent></Card>
        <Card className="lg:col-span-2"><CardHeader><CardTitle>Foto terbaru</CardTitle></CardHeader><CardContent className="pt-2">
          {hub.photos.length === 0 ? <p className="text-sm text-muted">Belum ada foto.</p> : (
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-8">{hub.photos.map((f: { id: number; storage_path: string }) => <li key={f.id}><SignedImage path={f.storage_path} alt="Foto proyek" className="aspect-square w-full rounded-lg border border-line object-cover" /></li>)}</ul>
          )}
        </CardContent></Card>
      </div>
    </>
  );
}
