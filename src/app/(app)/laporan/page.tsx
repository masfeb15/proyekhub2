import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, CalendarRange, ChartNoAxesCombined, FileSpreadsheet, FileText, Hourglass, MapPinned, Sun, TrendingDown, UserRound, Wallet } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { canAccess } from "@/lib/nav";
import { REPORTS } from "@/lib/reports/catalog";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = { title: "Laporan" };
export const dynamic = "force-dynamic";

const ICON: Record<string, typeof Sun> = {
  harian: Sun, mingguan: CalendarDays, bulanan: CalendarRange, "rekap-portofolio": ChartNoAxesCombined, "rekap-wilayah": MapPinned, "rekap-pm": UserRound, deviasi: TrendingDown, keterlambatan: Hourglass, "nilai-kontrak": Wallet,
};

export default async function LaporanPage() {
  const { profile } = await requireProfile();
  if (!canAccess(profile.role, "/laporan")) redirect("/");
  return (
    <>
      <PageHeader title="Laporan" description="Pilih jenis laporan, atur parameter, lihat pratinjau, lalu unduh sebagai Excel, PDF, atau CSV." />
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {REPORTS.map((r) => {
          const Icon = ICON[r.slug] ?? FileText;
          return (
            <li key={r.slug}>
              <Link href={`/laporan/${r.slug}`} className="block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-brand-600">
                <Card className="h-full transition-colors hover:bg-canvas">
                  <CardContent className="flex h-full flex-col gap-2 p-4">
                    <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-600/10 text-brand-700"><Icon className="h-5 w-5" aria-hidden /></span><span className="font-bold">{r.nama}</span></div>
                    <p className="flex-1 text-sm text-muted">{r.ringkas}</p>
                    <div className="flex gap-2 text-xs font-semibold text-muted"><span className="inline-flex items-center gap-1"><FileSpreadsheet className="h-3.5 w-3.5" aria-hidden />Excel</span><span className="inline-flex items-center gap-1"><FileText className="h-3.5 w-3.5" aria-hidden />PDF</span><span>CSV</span></div>
                  </CardContent>
                </Card>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
