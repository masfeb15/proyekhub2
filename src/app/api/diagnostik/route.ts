import { NextResponse } from "next/server";
import { readSupabaseEnv } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

/**
 * Pemeriksaan konfigurasi untuk pemecahan masalah. Tidak pernah menampilkan isi kunci;
 * hanya bentuknya (ada/tidak, panjang, host) dan hasil uji jangkau layanan Auth Supabase dari server.
 */
export async function GET() {
  const raw = {
    url_diisi: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    url_panjang: (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").length,
    url_berakhiran_rest_v1: /\/rest\/v1\/?$/.test((process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim()),
    kunci_diisi: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    kunci_panjang: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "").length,
    kunci_berawalan_eyJ: (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim().startsWith("eyJ"),
    kunci_mengandung_spasi: /\s/.test((process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim()),
  };

  const env = readSupabaseEnv();
  let auth: Record<string, unknown> = { diuji: false };
  if (env.ok) {
    try {
      const res = await fetch(`${env.url}/auth/v1/health`, {
        headers: { apikey: env.key },
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
      });
      auth = { diuji: true, status_http: res.status, host: new URL(env.url).host };
    } catch (e) {
      auth = { diuji: true, berhasil_dijangkau: false, galat: e instanceof Error ? e.message : String(e) };
    }
  }

  return NextResponse.json(
    { konfigurasi_valid: env.ok, alasan: env.ok ? null : env.reason, bentuk_variabel: raw, layanan_auth: auth, waktu: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
