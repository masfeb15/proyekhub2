import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canWrite } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/page-header";
import { NoteForm } from "@/components/catat/note-form";

export const metadata: Metadata = { title: "Catatan lapangan" };
export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { profile } = await requireProfile();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  if (!canWrite(profile.role)) redirect(`/proyek/${id}`);
  const supabase = await createClient();
  const { data: p } = await supabase.from("projects").select("kode, nama").eq("id", id).maybeSingle();
  if (!p) notFound();
  return (
    <>
      <Link href={`/catat/${id}`} className="mb-2 inline-flex min-h-9 items-center gap-1 text-sm text-muted hover:text-navy-900"><ChevronLeft className="h-4 w-4" aria-hidden />{p.kode}</Link>
      <PageHeader title="Catatan lapangan" description={p.nama} />
      <NoteForm projectId={id} jenis="catatan" />
    </>
  );
}
