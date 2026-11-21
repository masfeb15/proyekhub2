import { describe, expect, it } from "vitest";
import { canAccess, isActive, navForRole } from "./nav";
import { safeNextPath } from "./url";

describe("navigasi per role", () => {
  it("admin melihat semua menu sidebar termasuk Pengaturan", () => {
    const keys = navForRole("admin").sidebar.map((i) => i.key);
    expect(keys).toEqual(["dashboard", "proyek", "catat", "alert", "laporan", "pengaturan"]);
  });
  it("controller tidak melihat Pengaturan", () => {
    const keys = navForRole("controller").sidebar.map((i) => i.key);
    expect(keys).not.toContain("pengaturan");
    expect(keys).toContain("catat");
  });
  it("viewer tidak melihat Catat dan Pengaturan", () => {
    const keys = navForRole("viewer").sidebar.map((i) => i.key);
    expect(keys).not.toContain("catat");
    expect(keys).not.toContain("pengaturan");
  });
  it("tab bawah HP: 5 tab untuk admin/controller, 4 untuk viewer", () => {
    expect(navForRole("admin").mobileTabs.map((i) => i.key)).toEqual(["dashboard", "proyek", "catat", "alert", "menu"]);
    expect(navForRole("viewer").mobileTabs.map((i) => i.key)).toEqual(["dashboard", "proyek", "alert", "menu"]);
  });
  it("Pengaturan dan Laporan masuk ke halaman Menu di HP", () => {
    expect(navForRole("admin").menuOnly.map((i) => i.key)).toEqual(["laporan", "pengaturan"]);
    expect(navForRole("viewer").menuOnly.map((i) => i.key)).toEqual(["laporan"]);
  });
});

describe("hak akses halaman", () => {
  it("viewer tidak boleh membuka /catat atau /pengaturan/pengguna", () => {
    expect(canAccess("viewer", "/catat")).toBe(false);
    expect(canAccess("viewer", "/catat/progres")).toBe(false);
    expect(canAccess("viewer", "/pengaturan/pengguna")).toBe(false);
  });
  it("controller boleh /catat, tidak boleh /pengaturan", () => {
    expect(canAccess("controller", "/catat")).toBe(true);
    expect(canAccess("controller", "/pengaturan")).toBe(false);
  });
  it("halaman lain terbuka untuk semua role", () => {
    expect(canAccess("viewer", "/")).toBe(true);
    expect(canAccess("viewer", "/proyek/12")).toBe(true);
  });
});

describe("menu aktif", () => {
  it("Dashboard hanya aktif di /", () => {
    expect(isActive("/", "/")).toBe(true);
    expect(isActive("/proyek", "/")).toBe(false);
  });
  it("Proyek aktif di anak rutenya", () => {
    expect(isActive("/proyek/3/rab", "/proyek")).toBe(true);
    expect(isActive("/proyekx", "/proyek")).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("menerima jalur internal", () => {
    expect(safeNextPath("/proyek/5")).toBe("/proyek/5");
  });
  it("menolak alamat luar dan jalur berbahaya", () => {
    expect(safeNextPath("https://evil.com")).toBe("/");
    expect(safeNextPath("//evil.com")).toBe("/");
    expect(safeNextPath("/\\evil.com")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath("/login")).toBe("/");
  });
});

describe("data navigasi untuk komponen klien", () => {
  it("hanya berisi data biasa (tanpa komponen ikon) agar bisa dikirim dari Server Component", async () => {
    const { toClientItems } = await import("./nav");
    for (const role of ["admin", "controller", "viewer"] as const) {
      const nav = navForRole(role);
      for (const list of [nav.sidebar, nav.mobileTabs]) {
        const items = toClientItems(list);
        expect(JSON.parse(JSON.stringify(items))).toEqual(items);
        for (const it of items) expect(Object.keys(it).sort()).toEqual(["href", "key", "label"]);
      }
    }
  });
});
