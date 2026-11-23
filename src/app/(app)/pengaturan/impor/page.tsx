import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { canAccess } from "@/lib/nav";
import { PageHeader } from "@/components/page-header";
import { ImportWizard } from "@/components/import-wizard";

export const metadata: Metadata = { title: "Impor data" };

export default async function ImporPage() {
  const { profile } = await requireProfile();
  if (!canAccess(profile.role, "/pengaturan/impor")) redirect("/");
  return (
    <>
      <PageHeader title="Impor data" description="Berkas dibaca di peramban Anda, ditampilkan ringkasannya, lalu dikirim per kelompok ke database." />
      <ImportWizard />
    </>
  );
}
