import { createClient } from "@/lib/supabase/server";
import { toRpcArgs, type DashParams } from "./params";
import { normalizeDashboard, type DashboardData } from "./types";

export async function getDashboard(p: DashParams): Promise<{ data: DashboardData | null; error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_dashboard", toRpcArgs(p));
  if (error) return { data: null, error: error.message };
  return { data: normalizeDashboard(data), error: null };
}
