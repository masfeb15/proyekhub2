import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Database, FileUp, Hammer } from "lucide-react";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { canAccess } from "@/lib/nav";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Pengaturan" };

export default async function PengaturanPage() {
  const { profile } = await requireProfile();
  if (!canAccess(profile.role, "/pengaturan")) redirect("/");
  const items = [
    { href: "/pengaturan/master", icon: Database, title: "Master data", desc: "Wilayah, area, jenis proyek, dan Project Manager." },
    { href: "/pengaturan/impor", icon: FileUp, title: "Impor data", desc: "Impor database proyek dan riwayat progres lama dari Excel." },
  ];
  return (
    <>
      <PageHeader title="Pengaturan" />
      <Card className="divide-y divide-line">
        {items.map(({ href, icon: Icon, title, desc }) => (
          <Link key={href} href={href} className="flex min-h-14 items-center gap-3 px-4 py-3">
            <Icon className="h-5 w-5 text-muted" aria-hidden />
            <div className="flex-1"><div className="text-sm font-semibold">{title}</div><div className="text-xs text-muted">{desc}</div></div>
            <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
          </Link>
        ))}
        <div className="flex min-h-14 items-center gap-3 px-4 py-3 text-muted">
          <Hammer className="h-5 w-5" aria-hidden />
          <div className="text-sm">Ambang alert, kalender libur, pengguna, dan audit log dikerjakan di Tonggak 5.</div>
        </div>
      </Card>
    </>
  );
}
