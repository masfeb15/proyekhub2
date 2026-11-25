import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { canWrite } from "@/lib/types";
import type { MepCategory } from "@/lib/import/rab";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { RabImportWizard } from "@/components/rab/rab-import-wizard";

export const metadata: Metadata = { title: "Impor RAB" };
export const dynamic = "force-dynamic";

export default async function ImporRabPage({ params }: { params: Promise<{ id: string }> }) {
  const { profile } = await requireProfile();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  if (!canWrite(profile.role)) redirect(`/proyek/${id}`);
  const supabase = await createClient();
  const [p, v] = await Promise.all([
    supabase.from("projects").select("kode, nama, kategori_default").eq("id", id).maybeSingle(),
    supabase.from("boq_versions").select("id, status").eq("project_id", id),
  ]);
  if (!p.data) notFound();
  const versions = (v.data ?? []) as { id: number; status: string }[];
  const draft = versions.find((x) => x.status === "draft");
  const hasActive = versions.some((x) => x.status === "aktif");
  let draftItems: number | null = null;
  if (draft) {
    const c = await supabase.from("boq_items").select("id", { count: "exact", head: true }).eq("version_id", draft.id);
    draftItems = c.count ?? 0;
  }
  return (
    <>
      <Link href={`/proyek/${id}?tab=rab`} className="mb-2 inline-flex min-h-9 items-center gap-1 text-sm text-muted hover:text-navy-900"><ChevronLeft className="h-4 w-4" aria-hidden />Kembali ke RAB</Link>
      <PageHeader title="Impor RAB dari Excel" description={`${p.data.kode} · ${p.data.nama}`} />
      {hasActive && !draft ? (
        <Card><CardContent className="space-y-2 text-sm">
          <p className="font-semibold">Proyek ini sudah memiliki RAB aktif.</p>
          <p className="text-muted">RAB aktif dikunci. Untuk memasukkan revisi, buat <b>addendum</b> dulu di tab RAB (salinan RAB aktif menjadi draf), lalu impor berkas revisi ke draf itu.</p>
          <Link href={`/proyek/${id}?tab=rab`} className="font-semibold text-brand-700 underline">Ke tab RAB</Link>
        </CardContent></Card>
      ) : (
        <RabImportWizard projectId={id} kategoriDefault={(p.data.kategori_default as MepCategory) ?? "other"} draftItems={draftItems} />
      )}
    </>
  );
}
