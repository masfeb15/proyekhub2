// Nilai NEXT_PUBLIC_* harus dirujuk secara literal agar ditanam saat build.
// Pembacaan dibuat toleran terhadap kesalahan salin-tempel yang umum (spasi, tanda kutip,
// "NAMA=" ikut tertempel, akhiran /rest/v1) dan memberi alasan yang jelas bila tetap tidak valid.

export type SupabaseEnvResult = { ok: true; url: string; key: string } | { ok: false; reason: string };

function clean(raw: string | undefined, prefix: string): string {
  let s = (raw ?? "").trim();
  if (s.startsWith(prefix + "=")) s = s.slice(prefix.length + 1).trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) s = s.slice(1, -1).trim();
  return s;
}

export function readSupabaseEnv(): SupabaseEnvResult {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const rawKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!rawUrl) return { ok: false, reason: "NEXT_PUBLIC_SUPABASE_URL belum diisi." };
  if (!rawKey) return { ok: false, reason: "NEXT_PUBLIC_SUPABASE_ANON_KEY belum diisi." };

  let url = clean(rawUrl, "NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "").replace(/\/rest\/v1$/, "").replace(/\/+$/, "");
  const key = clean(rawKey, "NEXT_PUBLIC_SUPABASE_ANON_KEY");

  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("protokol");
    url = u.origin;
  } catch {
    return { ok: false, reason: "NEXT_PUBLIC_SUPABASE_URL bukan alamat yang valid. Isi hanya alamat project, mis. https://abcdefgh.supabase.co" };
  }
  if (/\s/.test(key) || key.length < 20) {
    return { ok: false, reason: "NEXT_PUBLIC_SUPABASE_ANON_KEY tampak tidak lengkap atau mengandung spasi/baris baru. Salin ulang kunci anon/publishable utuh." };
  }
  return { ok: true, url, key };
}

export function getSupabaseEnv(): { url: string; key: string } | null {
  const r = readSupabaseEnv();
  return r.ok ? { url: r.url, key: r.key } : null;
}
