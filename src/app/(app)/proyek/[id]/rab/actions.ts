"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { canWrite } from "@/lib/types";
import { validateItemForm, validateSectionForm } from "@/lib/rab/form";

const base = (id: number, versi?: number | null) => `/proyek/${id}?tab=rab${versi ? `&versi=${versi}` : ""}`;
function done(id: number, versi: number | null | undefined, pesan: string): never {
  revalidatePath(`/proyek/${id}`);
  redirect(`${base(id, versi)}&rab_pesan=${encodeURIComponent(pesan)}`);
}
function fail(id: number, versi: number | null | undefined, galat: string): never {
  redirect(`${base(id, versi)}&rab_galat=${encodeURIComponent(galat)}`);
}

async function writer(id: number) {
  const { profile } = await requireProfile();
  if (!canWrite(profile.role)) redirect(`/proyek/${id}`);
  return { profile, supabase: await createClient() };
}

function dbMsg(e: { code?: string; message: string }): string {
  if (e.code === "23505") return "Kode itu sudah dipakai pada versi RAB ini.";
  if (e.code === "55000" || /dikunci|bukan draft|draft/i.test(e.message)) return e.message;
  if (e.code === "42501" || /row-level security/i.test(e.message)) return "Anda tidak memiliki izin untuk perubahan ini.";
  if (e.code === "23514") return "Data tidak memenuhi aturan (periksa angka tidak negatif).";
  if (e.code === "P0001") return e.message;           // pesan dari fungsi database sudah berbahasa Indonesia
  return e.message.length < 200 ? e.message : "Perubahan tidak dapat disimpan. Coba lagi.";
}

export async function createEmptyDraft(projectId: number): Promise<void> {
  const { supabase, profile } = await writer(projectId);
  const { data, error } = await supabase.from("boq_versions").insert({ project_id: projectId, jenis: "awal", created_by: profile.id }).select("id").single();
  if (error) fail(projectId, null, dbMsg(error));
  done(projectId, data!.id as number, "Draf RAB kosong dibuat. Tambahkan bagian dan item, atau impor dari Excel.");
}

export async function createAddendum(projectId: number, formData: FormData): Promise<void> {
  const { supabase } = await writer(projectId);
  const jenis = String(formData.get("jenis") ?? "");
  const alasan = String(formData.get("alasan") ?? "").trim() || null;
  const tgl = String(formData.get("tgl_berlaku") ?? "") || new Date().toISOString().slice(0, 10);
  if (jenis !== "tambah" && jenis !== "kurang") fail(projectId, null, "Pilih jenis addendum (tambah atau kurang).");
  const { data, error } = await supabase.rpc("fn_create_addendum", { p_project_id: projectId, p_jenis: jenis, p_alasan: alasan, p_tgl_berlaku: tgl });
  if (error) fail(projectId, null, dbMsg(error));
  done(projectId, data as number, "Draf addendum dibuat dari salinan RAB aktif. Ubah itemnya atau impor revisi dari Excel, lalu aktifkan.");
}

export async function activateVersion(projectId: number, versionId: number): Promise<void> {
  const { supabase } = await writer(projectId);
  const { error } = await supabase.rpc("fn_activate_boq_version", { p_version_id: versionId });
  if (error) fail(projectId, versionId, dbMsg(error));
  done(projectId, versionId, "Versi RAB diaktifkan. Bobot dan progres dihitung dengan versi ini.");
}

export async function deleteDraft(projectId: number, versionId: number): Promise<void> {
  const { supabase } = await writer(projectId);
  const { error } = await supabase.from("boq_versions").delete().eq("id", versionId);
  if (error) fail(projectId, versionId, dbMsg(error));
  done(projectId, null, "Draf dihapus.");
}

export async function saveItem(projectId: number, versionId: number, itemId: number | null, sectionId: number, formData: FormData): Promise<void> {
  const { supabase } = await writer(projectId);
  const raw: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") raw[k] = v;
  const r = validateItemForm(raw);
  if (!r.ok) fail(projectId, versionId, Object.values(r.errors)[0] ?? "Data item tidak valid.");
  const d = r.data;
  const row: Record<string, unknown> = { kode: d.kode, uraian: d.uraian, satuan: d.satuan, volume: d.volume, harga_satuan: d.harga_satuan, kategori: d.kategori };
  if (d.nilai !== null) row.nilai = d.nilai;
  if (itemId === null) {
    const { count } = await supabase.from("boq_items").select("id", { count: "exact", head: true }).eq("version_id", versionId);
    const { error } = await supabase.from("boq_items").insert({ ...row, version_id: versionId, section_id: sectionId, urutan: (count ?? 0) + 1 });
    if (error) fail(projectId, versionId, dbMsg(error));
    done(projectId, versionId, "Item ditambahkan.");
  }
  // ubah: nilai dikosongkan di form => hitung ulang dari volume × harga
  if (d.nilai === null) row.nilai = Math.round(d.volume * d.harga_satuan * 100) / 100;
  const { error } = await supabase.from("boq_items").update(row).eq("id", itemId);
  if (error) fail(projectId, versionId, dbMsg(error));
  done(projectId, versionId, "Item disimpan.");
}

export async function deleteItem(projectId: number, versionId: number, itemId: number): Promise<void> {
  const { supabase } = await writer(projectId);
  const { error } = await supabase.from("boq_items").delete().eq("id", itemId);
  if (error) fail(projectId, versionId, dbMsg(error));
  done(projectId, versionId, "Item dihapus.");
}

export async function saveSection(projectId: number, versionId: number, sectionId: number | null, formData: FormData): Promise<void> {
  const { supabase } = await writer(projectId);
  const raw: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") raw[k] = v;
  const r = validateSectionForm(raw);
  if (!r.ok) fail(projectId, versionId, Object.values(r.errors)[0] ?? "Data bagian tidak valid.");
  const d = r.data;
  if (sectionId === null) {
    const { count } = await supabase.from("boq_sections").select("id", { count: "exact", head: true }).eq("version_id", versionId);
    const { error } = await supabase.from("boq_sections").insert({ version_id: versionId, nomor: d.nomor, nama: d.nama, kategori: d.kategori, urutan: (count ?? 0) + 1 });
    if (error) fail(projectId, versionId, error.code === "23505" ? "Nomor bagian itu sudah dipakai." : dbMsg(error));
    done(projectId, versionId, "Bagian ditambahkan.");
  }
  const { error } = await supabase.from("boq_sections").update({ nomor: d.nomor, nama: d.nama, kategori: d.kategori }).eq("id", sectionId);
  if (error) fail(projectId, versionId, error.code === "23505" ? "Nomor bagian itu sudah dipakai." : dbMsg(error));
  done(projectId, versionId, "Bagian disimpan.");
}

export async function deleteSection(projectId: number, versionId: number, sectionId: number): Promise<void> {
  const { supabase } = await writer(projectId);
  const { error } = await supabase.from("boq_sections").delete().eq("id", sectionId);
  if (error) fail(projectId, versionId, dbMsg(error));
  done(projectId, versionId, "Bagian beserta itemnya dihapus.");
}

export async function createBaseline(projectId: number): Promise<void> {
  const { supabase } = await writer(projectId);
  const { error } = await supabase.rpc("fn_create_baseline_report", { p_project_id: projectId });
  if (error) fail(projectId, null, dbMsg(error));
  done(projectId, null, "Laporan awal dibuat dari progres sistem lama. Laporan mingguan berikutnya dapat menyempurnakannya per item.");
}
