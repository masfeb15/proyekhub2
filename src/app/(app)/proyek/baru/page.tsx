import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { canWrite } from "@/lib/types";
import { getFilterOptions } from "@/lib/projects/queries";
import { PageHeader } from "@/components/page-header";
import { ProjectForm } from "@/components/projects/project-form";
import { saveProject } from "../actions";

export const metadata: Metadata = { title: "Proyek baru" };
export const dynamic = "force-dynamic";

export default async function ProyekBaruPage() {
  const { profile } = await requireProfile();
  if (!canWrite(profile.role)) redirect("/proyek");
  const options = await getFilterOptions();
  return (
    <>
      <PageHeader title="Proyek baru" />
      <ProjectForm action={saveProject.bind(null, null)} initial={{ lifecycle_status: "planning" }} options={options} cancelHref="/proyek" submitLabel="Simpan proyek" />
    </>
  );
}
