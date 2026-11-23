import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { canWrite } from "@/lib/types";
import { getFilterOptions, getProjectDetail } from "@/lib/projects/queries";
import { PageHeader } from "@/components/page-header";
import { ProjectForm } from "@/components/projects/project-form";
import { saveProject } from "../../actions";

export const metadata: Metadata = { title: "Ubah proyek" };
export const dynamic = "force-dynamic";

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export default async function UbahProyekPage({ params }: { params: Promise<{ id: string }> }) {
  const { profile } = await requireProfile();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  if (!canWrite(profile.role)) redirect(`/proyek/${id}`);
  const [detail, options] = await Promise.all([getProjectDetail(id), getFilterOptions()]);
  if (!detail) notFound();
  const r = detail.raw;
  const initial: Record<string, string> = {
    kode: s(r.kode), kode_spi: s(r.kode_spi), nama: s(r.nama), nama_pekerjaan: s(r.nama_pekerjaan), lokasi: s(r.lokasi),
    region_id: s(r.region_id), area_id: s(r.area_id), type_id: s(r.type_id), pm_id: s(r.pm_id), kategori_usaha: s(r.kategori_usaha),
    pic_sales: s(r.pic_sales), korwil_teknik: s(r.korwil_teknik), tahun_kontrak: s(r.tahun_kontrak),
    lifecycle_status: s(r.lifecycle_status), retensi_status: s(r.retensi_status),
    tgl_mulai: s(r.tgl_mulai), target_selesai: s(r.target_selesai), tgl_bast: s(r.tgl_bast),
    nilai_kontrak: r.nilai_kontrak === null || r.nilai_kontrak === undefined ? "" : String(Math.round(Number(r.nilai_kontrak))),
    ppn_rate: s(r.ppn_rate),
  };
  return (
    <>
      <PageHeader title="Ubah proyek" description={`${detail.view.kode} · ${detail.view.nama}`} />
      <ProjectForm action={saveProject.bind(null, id)} initial={initial} options={options} cancelHref={`/proyek/${id}`} submitLabel="Simpan perubahan" />
    </>
  );
}
