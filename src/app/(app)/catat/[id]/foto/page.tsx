import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canWrite } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { FotoLangsung } from "@/components/catat/foto-langsung";

export const metadata: Metadata = { title: "Foto" };
export const dynamic = "force-dynamic";

export default async function FotoPage({ params }: { params: Promise<{ id: string }> }) {
  const { profile } = await requireProfile();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  if (!canWrite(profile.role)) redirect(`/proyek/${id}`);
  const { data: p } = await (await createClient()).from("projects").select("kode, nama").eq("id", id).maybeSingle();
  if (!p) notFound();
  return (
    <>
      <Link href={`/catat/${id}`} className="mb-2 inline-flex min-h-9 items-center gap-1 text-sm text-muted hover:text-navy-900"><ChevronLeft className="h-4 w-4" aria-hidden />{p.kode}</Link>
      <PageHeader title="Foto proyek" description={p.nama} />
      <FotoLangsung projectId={id} />
    </>
  );
}
