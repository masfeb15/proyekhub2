import type { Metadata } from "next";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Pengaturan awal" };
export const dynamic = "force-dynamic";

export default function SetupPage() {
  if (getSupabaseEnv()) redirect("/");
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-xl font-bold">Aplikasi belum terhubung ke Supabase</h1>
      <p className="mt-2 text-sm text-muted">
        Variabel lingkungan berikut belum diisi. Isi di Cloudflare (Settings → Variables and Secrets, serta Build → Variables), lalu
        jalankan deploy ulang.
      </p>
      <ul className="mt-4 space-y-2 rounded-xl border border-line bg-white p-4 font-mono text-sm">
        <li>NEXT_PUBLIC_SUPABASE_URL</li>
        <li>NEXT_PUBLIC_SUPABASE_ANON_KEY</li>
      </ul>
      <p className="mt-3 text-sm text-muted">Nilainya ada di Supabase: Project Settings → API. Petunjuk lengkap ada di README.</p>
    </main>
  );
}
