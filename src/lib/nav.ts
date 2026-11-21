import type { LucideIcon } from "lucide-react";
import { Bell, FileText, FolderKanban, LayoutDashboard, Menu, PlusCircle, Settings } from "lucide-react";
import type { Role } from "./types";

export interface NavItem {
  key: "dashboard" | "proyek" | "catat" | "alert" | "laporan" | "pengaturan" | "menu";
  label: string;
  href: string;
  icon: LucideIcon;
  roles: Role[];
  /** Tampil di bilah tab bawah (HP). Item lain masuk ke halaman Menu. */
  mobileTab: boolean;
  /** Tampil di sidebar (desktop). */
  sidebar: boolean;
}

const ALL: Role[] = ["admin", "controller", "viewer"];

export const NAV_ITEMS: NavItem[] = [
  { key: "dashboard", label: "Dashboard", href: "/", icon: LayoutDashboard, roles: ALL, mobileTab: true, sidebar: true },
  { key: "proyek", label: "Proyek", href: "/proyek", icon: FolderKanban, roles: ALL, mobileTab: true, sidebar: true },
  { key: "catat", label: "Catat", href: "/catat", icon: PlusCircle, roles: ["admin", "controller"], mobileTab: true, sidebar: true },
  { key: "alert", label: "Alert", href: "/alert", icon: Bell, roles: ALL, mobileTab: true, sidebar: true },
  { key: "laporan", label: "Laporan", href: "/laporan", icon: FileText, roles: ALL, mobileTab: false, sidebar: true },
  { key: "pengaturan", label: "Pengaturan", href: "/pengaturan", icon: Settings, roles: ["admin"], mobileTab: false, sidebar: true },
  { key: "menu", label: "Menu", href: "/menu", icon: Menu, roles: ALL, mobileTab: true, sidebar: false },
];

/** Bentuk yang aman dikirim dari Server Component ke Client Component (tanpa komponen ikon). */
export type ClientNavItem = Pick<NavItem, "key" | "label" | "href">;
export function toClientItems(items: NavItem[]): ClientNavItem[] {
  return items.map(({ key, label, href }) => ({ key, label, href }));
}

export function navForRole(role: Role) {
  const items = NAV_ITEMS.filter((i) => i.roles.includes(role));
  return {
    sidebar: items.filter((i) => i.sidebar),
    mobileTabs: items.filter((i) => i.mobileTab),
    /** Item yang hanya muncul di halaman Menu (HP). */
    menuOnly: items.filter((i) => !i.mobileTab && i.key !== "menu"),
  };
}

export function canAccess(role: Role, pathname: string): boolean {
  const match = NAV_ITEMS.filter((i) => i.href !== "/" && (pathname === i.href || pathname.startsWith(i.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return match ? match.roles.includes(role) : true;
}

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}
