import { createClient } from "@/lib/supabase/server";
import { getFilterOptions } from "@/lib/projects/queries";
import type { Ctx, Names } from "./data";
import { parseReportParams } from "./params";

type Raw = Record<string, string | string[] | undefined>;

export function namesFrom(o: Awaited<ReturnType<typeof getFilterOptions>>): Names {
  const f = (list: { id: number; nama: string }[]) => (id: number | null) => (id === null ? "Semua" : list.find((x) => x.id === id)?.nama ?? `#${id}`);
  return { wilayah: f(o.regions), area: f(o.areas), pm: f(o.pms), jenis: f(o.types) };
}

/** Konteks pembuatan laporan: klien Supabase pengguna (RLS berlaku), parameter dari kueri, dan nama untuk label. */
export async function makeReportCtx(oleh: string, raw: Raw, opts?: Awaited<ReturnType<typeof getFilterOptions>>): Promise<{ ctx: Ctx; options: Awaited<ReturnType<typeof getFilterOptions>> }> {
  const options = opts ?? (await getFilterOptions());
  const supabase = await createClient();
  return { ctx: { supabase, p: parseReportParams(raw), names: namesFrom(options), oleh, now: new Date() }, options };
}
