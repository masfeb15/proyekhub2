"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { canWrite } from "@/lib/types";
import { validateProjectForm, type FormErrors } from "@/lib/projects/form";

export interface ProjectFormState {
  errors?: FormErrors;
  message?: string;
  values?: Record<string, string>;
}

function rawFrom(formData: FormData): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") raw[k] = v;
  return raw;
}

export async function saveProject(id: number | null, _prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  const { profile } = await requireProfile();
  const values = rawFrom(formData);
  if (!canWrite(profile.role)) return { message: "Anda tidak memiliki izin untuk mengubah data proyek.", values };

  const result = validateProjectForm(values);
  if (!result.ok) return { errors: result.errors, message: "Periksa kolom yang ditandai.", values };

  const supabase = await createClient();
  const d = result.data;
  const payload = { ...d };
  let savedId = id;
  if (id === null) {
    const { data, error } = await supabase.from("projects").insert({ ...payload, created_by: profile.id }).select("id").single();
    if (error) return { message: dbMessage(error), errors: error.code === "23505" ? { kode: "Kode proyek sudah dipakai." } : undefined, values };
    savedId = data.id as number;
  } else {
    const { error } = await supabase.from("projects").update(payload).eq("id", id);
    if (error) return { message: dbMessage(error), errors: error.code === "23505" ? { kode: "Kode proyek sudah dipakai." } : undefined, values };
  }
  revalidatePath("/proyek");
  redirect(`/proyek/${savedId}`);
}

export async function deleteProject(id: number): Promise<void> {
  const { profile } = await requireProfile();
  if (profile.role !== "admin") redirect(`/proyek/${id}`);
  const supabase = await createClient();
  const { error } = await supabase.from("projects").delete().eq("id", id);
  if (error) redirect(`/proyek/${id}?galat=hapus`);
  revalidatePath("/proyek");
  redirect("/proyek");
}

function dbMessage(error: { code?: string; message: string }): string {
  if (error.code === "23505") return "Kode proyek sudah dipakai proyek lain.";
  if (error.code === "42501" || /row-level security/i.test(error.message)) return "Anda tidak memiliki izin untuk menyimpan perubahan ini.";
  if (error.code === "23514") return "Data tidak memenuhi aturan database (periksa tanggal dan angka).";
  return "Data tidak dapat disimpan. Coba lagi; jika berulang, hubungi admin.";
}
