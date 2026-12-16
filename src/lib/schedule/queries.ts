import { createClient } from "@/lib/supabase/server";
import type { ActStatus, GAct, GMs, MsStatus } from "./gantt";

export interface ActivityRow extends GAct { kategori: string | null; persen_rencana: number }
export interface MilestoneRow extends GMs { tgl_tercapai: string | null }
export interface ScheduleData {
  activities: ActivityRow[];
  milestones: MilestoneRow[];
  counts: Record<ActStatus, number>;
  project: { tgl_mulai: string | null; target_selesai: string | null; tgl_bast: string | null };
  hasActiveRab: boolean;
}

export async function getSchedule(projectId: number): Promise<ScheduleData> {
  const supabase = await createClient();
  const [a, m, p, v] = await Promise.all([
    supabase.from("v_activity_status").select("id, nama, urutan, kategori, rencana_mulai, rencana_selesai, aktual_mulai, aktual_selesai, persen_selesai, persen_rencana, status").eq("project_id", projectId).order("urutan").order("rencana_mulai").order("id").limit(500),
    supabase.from("v_milestone_status").select("id, nama, tanggal, tercapai, tgl_tercapai, status").eq("project_id", projectId).order("tanggal").order("id").limit(200),
    supabase.from("projects").select("tgl_mulai, target_selesai, tgl_bast").eq("id", projectId).maybeSingle(),
    supabase.from("boq_versions").select("id").eq("project_id", projectId).eq("status", "aktif").maybeSingle(),
  ]);
  const activities = ((a.data ?? []) as Record<string, unknown>[]).map((x) => ({
    id: Number(x.id), nama: String(x.nama), urutan: Number(x.urutan), kategori: (x.kategori as string | null) ?? null,
    rencana_mulai: String(x.rencana_mulai), rencana_selesai: String(x.rencana_selesai),
    aktual_mulai: (x.aktual_mulai as string | null) ?? null, aktual_selesai: (x.aktual_selesai as string | null) ?? null,
    persen_selesai: Number(x.persen_selesai), persen_rencana: Number(x.persen_rencana), status: x.status as ActStatus,
  }));
  const counts: Record<ActStatus, number> = { selesai: 0, terlambat: 0, berpotensi_terlambat: 0, berjalan: 0, belum_mulai: 0 };
  for (const x of activities) counts[x.status]++;
  return {
    activities,
    milestones: ((m.data ?? []) as Record<string, unknown>[]).map((x) => ({ id: Number(x.id), nama: String(x.nama), tanggal: String(x.tanggal), tercapai: Boolean(x.tercapai), tgl_tercapai: (x.tgl_tercapai as string | null) ?? null, status: x.status as MsStatus })),
    counts,
    project: { tgl_mulai: p.data?.tgl_mulai ?? null, target_selesai: p.data?.target_selesai ?? null, tgl_bast: p.data?.tgl_bast ?? null },
    hasActiveRab: !!v.data,
  };
}
