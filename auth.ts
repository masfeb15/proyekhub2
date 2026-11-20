import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

/** Sesi + profil pengguna saat ini (dibaca sekali per permintaan). */
export const getSessionProfile = cache(async () => {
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
