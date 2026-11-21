import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readSupabaseEnv } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Pengaturan awal" };
export const dynamic = "force-dynamic";

export default function SetupPage() {
  const env = readSupabaseEnv();
  if (env.ok) redirect("/");
  return (
    <main className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-xl font-bold">Aplikasi belum terhubung ke Supabase</h1>
      <p className="mt-3 rounded-lg border border-amber-600/40 bg-amber-50 px-3 py-2 text-sm font-medium text-warn">{env.reason}</p>
      <p className="mt-3 text-sm text-muted">
        Periksa variabel lingkungan berikut di tempat hosting (Vercel: Settings → Environment Variables; Cloudflare: Settings → Variables), lalu
        jalankan deploy ulang karena nilai ditanam saat build.
      </p>
      <ul className="mt-4 space-y-2 rounded-xl border border-line bg-white p-4 font-mono text-sm">
        <li>NEXT_PUBLIC_SUPABASE_URL</li>
        <li>NEXT_PUBLIC_SUPABASE_ANON_KEY</li>
      </ul>
      <p className="mt-3 text-sm text-muted">
        Nilainya ada di Supabase: Project Settings → API. Detail pemeriksaan tersedia di <code>/api/diagnostik</code>.
      </p>
    </main>
  );
}
