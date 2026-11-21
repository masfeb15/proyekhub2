"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/url";

export interface LoginState {
  error?: string;
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(String(formData.get("next") ?? ""));

  if (!email || !password) return { error: "Isi email dan kata sandi." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("invalid login")) return { error: "Email atau kata sandi salah." };
    if (msg.includes("email not confirmed")) return { error: "Email belum dikonfirmasi. Hubungi admin." };
    if (msg.includes("rate limit") || msg.includes("too many")) return { error: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." };
    return { error: "Tidak dapat masuk saat ini. Periksa koneksi lalu coba lagi." };
  }
  redirect(next);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
