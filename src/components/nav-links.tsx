"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/lib/nav";
import { isActive } from "@/lib/nav";
import { cn } from "@/lib/utils";

export function SidebarNav({ items, alertCount }: { items: NavItem[]; alertCount: number }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigasi utama" className="flex flex-col gap-1 px-3">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
              active ? "bg-white/15 text-white" : "text-slate-300 hover:bg-white/10 hover:text-white",
            )}
          >
            <Icon className="h-5 w-5" aria-hidden />
            <span className="flex-1">{item.label}</span>
            {item.key === "alert" && alertCount > 0 ? (
              <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white tabular">{alertCount}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomTabs({ items, alertCount }: { items: NavItem[]; alertCount: number }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Navigasi bawah"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="flex h-16 items-center justify-around">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          if (item.key === "catat") {
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-label="Catat"
                  className="flex h-12 items-center gap-1.5 rounded-full bg-brand-600 px-5 text-sm font-bold text-white shadow-sm active:bg-brand-700"
                >
                  <Icon className="h-5 w-5" aria-hidden />
                  Catat
                </Link>
              </li>
            );
          }
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 px-2 text-xs",
                  active ? "font-bold text-navy-900" : "font-medium text-muted",
                )}
              >
                <Icon className="h-5 w-5" aria-hidden />
                {item.label}
                {item.key === "alert" && alertCount > 0 ? (
                  <span className="absolute -top-0.5 right-0 rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-4 text-white tabular">
                    {alertCount > 99 ? "99+" : alertCount}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
