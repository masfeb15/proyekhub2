import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getSessionProfile } from "@/lib/auth";
import { navForRole } from "@/lib/nav";
import { ROLE_LABEL } from "@/lib/types";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { InstallButton } from "@/components/install-button";
import { SignOutButton } from "@/components/sign-out-button";

export const metadata: Metadata = { title: "Menu" };

export default async function MenuPage() {
  const session = await getSessionProfile();
  const profile = session!.profile!;
  const { menuOnly } = navForRole(profile.role);
  return (
    <>
      <PageHeader title="Menu" />
      <Card>
        <CardContent>
          <div className="font-semibold">{profile.nama}</div>
          <div className="text-sm text-muted">
            {ROLE_LABEL[profile.role]} · {session!.user.email}
          </div>
        </CardContent>
      </Card>
      <Card className="mt-3 divide-y divide-line">
        {menuOnly.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.key} href={item.href} className="flex min-h-12 items-center gap-3 px-4 text-sm font-medium">
              <Icon className="h-5 w-5 text-muted" aria-hidden />
              <span className="flex-1">{item.label}</span>
              <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
            </Link>
          );
        })}
      </Card>
      <div className="mt-4 flex flex-col gap-2">
        <InstallButton />
        <SignOutButton variant="outline" />
      </div>
    </>
  );
}
