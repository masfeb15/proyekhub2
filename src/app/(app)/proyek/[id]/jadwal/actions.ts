"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { canWrite } from "@/lib/types";
import { todayIso } from "@/lib/catat/week";
import { patchFinish, patchProgress, patchStart, validateActivityForm, validateMilestoneForm, type ActivityFields, type Result } from "@/lib/schedule/form";
import type { MepCategory } from "@/lib/import/rab";

const base = (id: number) => `/proyek/${id}?tab=jadwal`;
function done(id: number, pesan: string): never {
  revalidatePath(`/proyek/${id}`);
  redirect(`${base(id)}&jadwal_pesan=${encodeURIComponent(pesan)}`);
}
function fail(id: number, galat: string): never {
  redirect(`${base(id)}&jadwal_galat=${encodeURIComponent(galat)}`);
}
async function writer(id: number) {
  const { profile } = await requireProfile();
  if (!canWrite(profile.role)) redirect(`/proyek/${id}`);
  return { profile, supabase: await createClient() };
}
function dbMsg(e: { code?: string; message: string }): string {
  if (e.code === "42501" || /row-level security/i.test(e.message)) return "Anda tidak memiliki izin untuk perubahan ini.";
  if (e.code === "23514") return "Data tidak memenuhi aturan jadwal (periksa urutan tanggal dan persen).";
  if (e.code === "P0001") return e.message;                       // pesan fungsi database sudah berbahasa Indonesia
  return e.message.length < 200 ? e.message : "Perubahan tidak dapat disimpan. Coba lagi.";
}
const val = <T,>(r: Result<T>, id: number): T => { if (!r.ok) fail(id, r.error); return r.data; };

async function loadActivity(supabase: Awaited<ReturnType<typeof createClient>>, projectId: number, activityId: number): Promise<ActivityFields> {
  const { data, error } = await supabase.from("activities").select("nama, kategori, rencana_mulai, rencana_selesai, aktual_mulai, aktual_selesai, persen_selesai").eq("id", activityId).eq("project_id", projectId).maybeSingle();
  if (error) fail(projectId, dbMsg(error));
  if (!data) fail(projectId, "Aktivitas tidak ditemukan.");
  return { ...data, kategori: data.kategori as MepCategory | null, persen_selesai: Number(data.persen_selesai) };
}

export async function generateFromRab(projectId: number): Promise<void> {
  const { supabase } = await writer(projectId);
  const { data, error } = await supabase.rpc("fn_generate_activities", { p_project_id: projectId });
  if (error) fail(projectId, dbMsg(error));
  done(projectId, `${data} aktivitas dibuat dari bagian RAB. Ini draf awal: sesuaikan tanggal dan tambah/hapus aktivitas sesuai jadwal sebenarnya.`);
}

export async function saveActivity(projectId: number, activityId: number | null, formData: FormData): Promise<void> {
  const { supabase } = await writer(projectId);
  const d = val(validateActivityForm(formData, todayIso()), projectId);
  if (activityId === null) {
    const { data: last } = await supabase.from("activities").select("urutan").eq("project_id", projectId).order("urutan", { ascending: false }).limit(1).maybeSingle();
    const { error } = await supabase.from("activities").insert({ project_id: projectId, urutan: (last?.urutan ?? 0) + 10, ...d });
    if (error) fail(projectId, dbMsg(error));
    done(projectId, "Aktivitas ditambahkan.");
  }
  const { error } = await supabase.from("activities").update(d).eq("id", activityId).eq("project_id", projectId);
  if (error) fail(projectId, dbMsg(error));
  done(projectId, "Aktivitas disimpan.");
}

export async function activityStart(projectId: number, activityId: number): Promise<void> {
  const { supabase } = await writer(projectId);
  const d = val(patchStart(await loadActivity(supabase, projectId, activityId), todayIso()), projectId);
  const { error } = await supabase.from("activities").update(d).eq("id", activityId).eq("project_id", projectId);
  if (error) fail(projectId, dbMsg(error));
  done(projectId, "Aktivitas ditandai sudah dimulai.");
}

export async function activityProgress(projectId: number, activityId: number, formData: FormData): Promise<void> {
  const { supabase } = await writer(projectId);
  const raw = String(formData.get("persen_selesai") ?? "").trim().replace(",", ".");
  const persen = Number(raw);
  if (raw === "" || !Number.isFinite(persen) || persen < 0 || persen > 100) fail(projectId, "Persen selesai harus antara 0 dan 100.");
  const d = val(patchProgress(await loadActivity(supabase, projectId, activityId), persen, todayIso()), projectId);
  const { error } = await supabase.from("activities").update(d).eq("id", activityId).eq("project_id", projectId);
  if (error) fail(projectId, dbMsg(error));
  done(projectId, `Progres aktivitas diperbarui menjadi ${persen}%.`);
}

export async function activityFinish(projectId: number, activityId: number): Promise<void> {
  const { supabase } = await writer(projectId);
  const d = val(patchFinish(await loadActivity(supabase, projectId, activityId), todayIso()), projectId);
  const { error } = await supabase.from("activities").update(d).eq("id", activityId).eq("project_id", projectId);
  if (error) fail(projectId, dbMsg(error));
  done(projectId, "Aktivitas ditandai selesai.");
}

export async function deleteActivity(projectId: number, activityId: number): Promise<void> {
  const { supabase } = await writer(projectId);
  const { error } = await supabase.from("activities").delete().eq("id", activityId).eq("project_id", projectId);
  if (error) fail(projectId, dbMsg(error));
  done(projectId, "Aktivitas dihapus.");
}

export async function saveMilestone(projectId: number, milestoneId: number | null, formData: FormData): Promise<void> {
  const { supabase } = await writer(projectId);
  const d = val(validateMilestoneForm(formData), projectId);
  if (milestoneId === null) {
    const { error } = await supabase.from("milestones").insert({ project_id: projectId, ...d });
    if (error) fail(projectId, dbMsg(error));
    done(projectId, "Milestone ditambahkan.");
  }
  const { error } = await supabase.from("milestones").update(d).eq("id", milestoneId).eq("project_id", projectId);
  if (error) fail(projectId, dbMsg(error));
  done(projectId, "Milestone disimpan.");
}

export async function toggleMilestone(projectId: number, milestoneId: number, tercapai: boolean): Promise<void> {
  const { supabase } = await writer(projectId);
  const { error } = await supabase.from("milestones").update({ tercapai, tgl_tercapai: tercapai ? todayIso() : null }).eq("id", milestoneId).eq("project_id", projectId);
  if (error) fail(projectId, dbMsg(error));
  done(projectId, tercapai ? "Milestone ditandai tercapai." : "Tanda tercapai dibatalkan.");
}

export async function deleteMilestone(projectId: number, milestoneId: number): Promise<void> {
  const { supabase } = await writer(projectId);
  const { error } = await supabase.from("milestones").delete().eq("id", milestoneId).eq("project_id", projectId);
  if (error) fail(projectId, dbMsg(error));
  done(projectId, "Milestone dihapus.");
}
