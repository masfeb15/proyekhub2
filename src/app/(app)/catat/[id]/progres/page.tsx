import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canWrite } from "@/lib/types";
import { getProgressFormData } from "@/lib/catat/queries";
import { weekLabel } from "@/lib/catat/week";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { ProgressForm } from "@/components/catat/progress-form";

export const metadata: Metadata = { title: "Progres mingguan" };
export const dynamic = "force-dynamic";

export default async function ProgresPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { profile } = await requireProfile();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  if (!canWrite(profile.role)) redirect(`/proyek/${id}`);
  const data = await getProgressFormData(id, (await searchParams).minggu);
  if (!data) notFound();

  return (
    <>
      <Link href={`/catat/${id}`} className="mb-2 inline-flex min-h-9 items-center gap-1 text-sm text-muted hover:text-navy-900"><ChevronLeft className="h-4 w-4" aria-hidden />{data.project.kode}</Link>
      <PageHeader title="Progres mingguan" description={data.project.nama} />
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Pilih minggu">
        {data.weeks.map((w) => (
          <Link key={w} href={`/catat/${id}/progres?minggu=${w}`} role="tab" aria-selected={w === data.week}
            className={cn("shrink-0 rounded-full border px-3 py-2 text-xs font-semibold", w === data.week ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white text-navy-900")}>
            {weekLabel(w)}
          </Link>
        ))}
      </div>
      {data.versionId === null ? (
        <Card><CardContent className="space-y-2 text-sm">
          <p className="font-semibold">Proyek ini belum memiliki RAB aktif.</p>
          <p className="text-muted">Progres dilaporkan per item RAB. Impor dan aktifkan RAB terlebih dahulu.</p>
          <Link href={`/proyek/${id}?tab=rab`} className="font-semibold text-brand-700 underline">Ke tab RAB</Link>
        </CardContent></Card>
      ) : (
        <ProgressForm key={`${id}:${data.week}`} data={data} />
      )}
    </>
  );
}
