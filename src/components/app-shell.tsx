import { navForRole, toClientItems } from "@/lib/nav";
import { ROLE_LABEL, type Profile } from "@/lib/types";
import { SidebarNav, BottomTabs } from "@/components/nav-links";
import { InstallButton } from "@/components/install-button";
import { SignOutButton } from "@/components/sign-out-button";
import { ConnectivityBadge } from "@/components/catat/connectivity-badge";

export const APP_NAME = "Project Controller — PT Sandana";

export function AppShell({ profile, alertCount, children }: { profile: Profile; alertCount: number; children: React.ReactNode }) {
  const nav = navForRole(profile.role);
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[16rem_1fr]">
      {/* Sidebar desktop/tablet */}
      <aside className="sticky top-0 hidden h-dvh flex-col bg-navy-900 text-white md:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={36} height={34} className="rounded-md bg-white p-0.5" />
          <div className="leading-tight">
            <div className="text-sm font-bold">Project Controller</div>
            <div className="text-xs text-slate-300">PT Sandana</div>
          </div>
        </div>
        <SidebarNav items={toClientItems(nav.sidebar)} alertCount={alertCount} />
        <div className="mt-auto space-y-2 border-t border-white/10 p-4">
          <div className="text-sm font-semibold">{profile.nama}</div>
          <div className="text-xs text-slate-300">{ROLE_LABEL[profile.role]}</div>
          <ConnectivityBadge className="w-full justify-center" />
          <InstallButton className="w-full" />
          <SignOutButton className="w-full justify-start text-white hover:bg-white/10" />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Bilah atas HP */}
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-white px-4 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] md:hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={28} height={26} />
          <span className="min-w-0 flex-1 truncate text-sm font-bold">{APP_NAME}</span>
          <ConnectivityBadge />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-4 md:px-8 md:pb-10 md:pt-8">{children}</main>
      </div>

      <BottomTabs items={toClientItems(nav.mobileTabs)} alertCount={alertCount} />
    </div>
  );
}
