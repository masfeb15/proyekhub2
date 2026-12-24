import { reportBySlug, type ReportDef } from "../catalog";
import type { Ctx } from "../data";
import type { ReportData } from "../types";
import { buildBulanan, buildHarian, buildMingguan } from "./ops";
import { buildDeviasi, buildPm, buildPortofolio, buildWilayah } from "./rekap";
import { buildKeterlambatan, buildNilaiKontrak } from "./risk";

const BUILDERS: Record<string, (def: ReportDef, ctx: Ctx) => Promise<ReportData>> = {
  harian: buildHarian, mingguan: buildMingguan, bulanan: buildBulanan, "rekap-portofolio": buildPortofolio, "rekap-wilayah": buildWilayah,
  "rekap-pm": buildPm, deviasi: buildDeviasi, keterlambatan: buildKeterlambatan, "nilai-kontrak": buildNilaiKontrak,
};

export async function buildReport(slug: string, ctx: Ctx): Promise<ReportData | null> {
  const def = reportBySlug(slug);
  const b = BUILDERS[slug];
  return def && b ? b(def, ctx) : null;
}
