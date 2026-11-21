import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readSupabaseEnv } from "./supabase/env";

const KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abcdefghijklmnopqrstuvwxyz.0123456789";
const saved = { ...process.env };

function setEnv(url: string | undefined, key: string | undefined) {
  if (url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  if (key === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = key;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
}

describe("readSupabaseEnv", () => {
  beforeEach(() => setEnv(undefined, undefined));
  afterEach(() => {
    process.env = { ...saved };
  });

  it("nilai benar diterima apa adanya", () => {
    setEnv("https://abc.supabase.co", KEY);
    expect(readSupabaseEnv()).toEqual({ ok: true, url: "https://abc.supabase.co", key: KEY });
  });
  it("membersihkan spasi, kutip, garis miring akhir, dan /rest/v1", () => {
    setEnv('  "https://abc.supabase.co/rest/v1/"  ', ` ${KEY}\n`);
    expect(readSupabaseEnv()).toEqual({ ok: true, url: "https://abc.supabase.co", key: KEY });
  });
  it("memaafkan 'NAMA=' yang ikut tertempel", () => {
    setEnv("NEXT_PUBLIC_SUPABASE_URL=https://abc.supabase.co", `NEXT_PUBLIC_SUPABASE_ANON_KEY=${KEY}`);
    expect(readSupabaseEnv()).toEqual({ ok: true, url: "https://abc.supabase.co", key: KEY });
  });
  it("memberi alasan jelas bila kosong atau tidak valid", () => {
    expect(readSupabaseEnv()).toMatchObject({ ok: false });
    setEnv("abc.supabase.co", KEY);
    expect(readSupabaseEnv()).toMatchObject({ ok: false, reason: expect.stringContaining("URL") });
    setEnv("https://abc.supabase.co", "pendek");
    expect(readSupabaseEnv()).toMatchObject({ ok: false, reason: expect.stringContaining("ANON_KEY") });
    setEnv("https://abc.supabase.co", "eyJ bagian pertama kunci yang\nterpotong");
    expect(readSupabaseEnv()).toMatchObject({ ok: false });
  });
});
