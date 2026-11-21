import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import type { Profile } from "@/lib/types";

/** Sesi + profil pengguna saat ini (dibaca sekali per permintaan). */
export const getSessionProfile = cache(async () => {
  // Variabel lingkungan belum diisi: tampilkan halaman petunjuk, bukan galat server.
  if (!getSupabaseEnv()) redirect("/setup");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("profiles")
    .select("id, nama, role, is_active")
    .eq("id", user.id)
    .maybeSingle();
  return { user, profile: (data as Profile | null) ?? null };
});

/**
 * Untuk halaman yang hanya boleh dibuka pengguna aktif. Halaman dan layout dirender bersamaan,
 * jadi setiap halaman harus memastikan sendiri (tidak boleh mengandalkan layout).
 */
export async function requireProfile() {
  const session = await getSessionProfile();
  if (!session) redirect("/login");
  if (!session.profile || !session.profile.is_active) redirect("/belum-aktif");
  return { user: session.user, profile: session.profile };
}
