"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const TABLES = ["regions", "areas", "project_types", "project_managers"] as const;
export type MasterTable = (typeof TABLES)[number];
const TAB_OF: Record<MasterTable, string> = { regions: "wilayah", areas: "area", project_types: "jenis", project_managers: "pm" };

function back(table: MasterTable, galat?: string): never {
  redirect(`/pengaturan/master?tab=${TAB_OF[table]}${galat ? `&galat=${encodeURIComponent(galat)}` : ""}`);
}

async function guard(table: string): Promise<MasterTable> {
  const { profile } = await requireProfile();
  if (profile.role !== "admin") redirect("/");
  if (!(TABLES as readonly string[]).includes(table)) redirect("/pengaturan/master");
  return table as MasterTable;
}

export async function addMaster(table: string, formData: FormData): Promise<void> {
  const t = await guard(table);
  const nama = String(formData.get("nama") ?? "").replace(/\s+/g, " ").trim();
  if (!nama) back(t, "Nama wajib diisi.");
  const row: Record<string, unknown> = { nama };
  if (t === "areas") {
    const region = Number(formData.get("region_id"));
    if (!Number.isInteger(region) || region <= 0) back(t, "Pilih wilayah untuk area ini.");
    row.region_id = region;
  }
  const supabase = await createClient();
  const { error } = await supabase.from(t).insert(row);
  if (error) back(t, error.code === "23505" ? "Nama itu sudah ada." : "Tidak dapat menyimpan. Coba lagi.");
  revalidatePath("/pengaturan/master");
  back(t);
}

export async function updateMaster(table: string, id: number, formData: FormData): Promise<void> {
  const t = await guard(table);
  const nama = String(formData.get("nama") ?? "").replace(/\s+/g, " ").trim();
  const aktif = formData.get("is_active") === "on";
  if (!nama) back(t, "Nama wajib diisi.");
  const supabase = await createClient();
  const { error } = await supabase.from(t).update({ nama, is_active: aktif }).eq("id", id);
  if (error) back(t, error.code === "23505" ? "Nama itu sudah dipakai." : "Tidak dapat menyimpan. Coba lagi.");
  revalidatePath("/pengaturan/master");
  back(t);
}
