import { createClient } from "@/lib/supabase/server";
import { mergeSCurve, withOrigin, type CurvePoint } from "@/lib/dashboard/charts";

export interface SCurveData {
  points: CurvePoint[];
  manualTargets: number;
  totalTargets: number;
  latest: { minggu: string; aktual: number; target: number | null; deviasi: number | null } | null;
  dates: { tgl_mulai: string | null; target_selesai: string | null; tgl_bast: string | null };
}

export async function getSCurve(projectId: number): Promise<SCurveData> {
  const supabase = await createClient();
  const [t, r, p] = await Promise.all([
    supabase.from("progress_targets").select("tanggal_minggu, target_kumulatif, is_manual").eq("project_id", projectId).order("tanggal_minggu").limit(1000),
    supabase.from("v_project_deviation").select("tanggal_minggu, aktual_kumulatif, target_kumulatif, deviasi").eq("project_id", projectId).order("tanggal_minggu").limit(1000),
    supabase.from("projects").select("tgl_mulai, target_selesai, tgl_bast").eq("id", projectId).maybeSingle(),
  ]);
  const targets = ((t.data ?? []) as { tanggal_minggu: string; target_kumulatif: number; is_manual: boolean }[]).map((x) => ({ ...x, target_kumulatif: Number(x.target_kumulatif) }));
  const reports = ((r.data ?? []) as { tanggal_minggu: string; aktual_kumulatif: number; target_kumulatif: number | null; deviasi: number | null }[]).map((x) => ({
    tanggal_minggu: x.tanggal_minggu, aktual_kumulatif: Number(x.aktual_kumulatif), target_kumulatif: x.target_kumulatif === null ? null : Number(x.target_kumulatif), deviasi: x.deviasi === null ? null : Number(x.deviasi),
  }));
  const last = reports.at(-1);
  return {
    points: withOrigin(mergeSCurve(targets, reports)),
    manualTargets: targets.filter((x) => x.is_manual).length,
    totalTargets: targets.length,
    latest: last ? { minggu: last.tanggal_minggu, aktual: last.aktual_kumulatif, target: last.target_kumulatif, deviasi: last.deviasi } : null,
    dates: { tgl_mulai: p.data?.tgl_mulai ?? null, target_selesai: p.data?.target_selesai ?? null, tgl_bast: p.data?.tgl_bast ?? null },
  };
}

export interface BreakdownData {
  latest: { reportId: number; minggu: string; aktual: number } | null;
  categories: { kategori: string; bobot: number; progres: number; kontribusi: number }[];
  sections: { id: number; nomor: string; nama: string; bobot: number; progres: number }[];
  tertinggal: { kode: string; uraian: string; persen: number; bobot: number; sisa: number }[];
}

export async function getBreakdown(projectId: number): Promise<BreakdownData> {
  const supabase = await createClient();
  const empty: BreakdownData = { latest: null, categories: [], sections: [], tertinggal: [] };
  const { data: lat } = await supabase.from("v_project_latest").select("report_id, tanggal_minggu, aktual_kumulatif").eq("project_id", projectId).maybeSingle();
  if (!lat) return empty;
  const reportId = Number(lat.report_id);
  const { data: ver } = await supabase.from("boq_versions").select("id").eq("project_id", projectId).eq("status", "aktif").maybeSingle();
  const [cat, pi, bi, wt, sec] = await Promise.all([
    supabase.from("v_progress_by_category").select("kategori, bobot_kategori, progres_kategori, kontribusi").eq("report_id", reportId),
    supabase.from("progress_items").select("item_key, percent_complete").eq("report_id", reportId).limit(2000),
    ver ? supabase.from("boq_items").select("id, item_key, kode, uraian, section_id").eq("version_id", ver.id).limit(2000) : Promise.resolve({ data: [] as never[] }),
    ver ? supabase.from("v_boq_item_weights").select("item_id, bobot").eq("version_id", ver.id).limit(2000) : Promise.resolve({ data: [] as never[] }),
    ver ? supabase.from("boq_sections").select("id, nomor, nama").eq("version_id", ver.id).order("urutan") : Promise.resolve({ data: [] as never[] }),
  ]);
  const pct = new Map<string, number>(((pi.data ?? []) as { item_key: string; percent_complete: number }[]).map((x) => [x.item_key, Number(x.percent_complete)]));
  const bobot = new Map<number, number>(((wt.data ?? []) as { item_id: number; bobot: number }[]).map((x) => [x.item_id, Number(x.bobot)]));
  const items = ((bi.data ?? []) as { id: number; item_key: string; kode: string; uraian: string; section_id: number }[]).map((i) => {
    const b = bobot.get(i.id) ?? 0, p = pct.get(i.item_key) ?? 0;
    return { ...i, bobot: b, persen: p, sisa: (b * (100 - p)) / 100 };
  });
  const sections = ((sec.data ?? []) as { id: number; nomor: string; nama: string }[]).map((s) => {
    const its = items.filter((i) => i.section_id === s.id);
    const b = its.reduce((a, i) => a + i.bobot, 0);
    return { ...s, bobot: b, progres: b > 0 ? its.reduce((a, i) => a + (i.bobot * i.persen) / 100, 0) / b * 100 : 0 };
  });
  return {
    latest: { reportId, minggu: String(lat.tanggal_minggu), aktual: Number(lat.aktual_kumulatif) },
    categories: ((cat.data ?? []) as { kategori: string; bobot_kategori: number; progres_kategori: number; kontribusi: number }[]).map((c) => ({ kategori: c.kategori, bobot: Number(c.bobot_kategori), progres: Number(c.progres_kategori), kontribusi: Number(c.kontribusi) })),
    sections,
    tertinggal: items.filter((i) => i.sisa > 0).sort((a, b) => b.sisa - a.sisa).slice(0, 10).map((i) => ({ kode: i.kode, uraian: i.uraian, persen: i.persen, bobot: i.bobot, sisa: i.sisa })),
  };
}
