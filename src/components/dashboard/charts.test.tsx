// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { cloneElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// ResponsiveContainer butuh ukuran dari DOM; di uji diberi ukuran tetap.
vi.mock("recharts", async (orig) => {
  const R = await orig<typeof import("recharts")>();
  return {
    ...R,
    ResponsiveContainer: ({ children }: { children: React.ReactElement<{ width?: number; height?: number }> }) => (
      <div style={{ width: 600, height: 300 }}>{cloneElement(children, { width: 600, height: 300 })}</div>
    ),
  };
});

import { CurveChart, GroupBars, MonthlyBars, StatusDonut } from "./charts";

afterEach(() => cleanup());

describe("grafik dashboard", () => {
  it("CurveChart: tanpa data menampilkan keterangan, bukan grafik kosong", () => {
    render(<CurveChart points={[{ minggu: "2026-11-02", target: null, aktual: null }]} label="Kurva S" />);
    expect(screen.getByText(/Belum ada data target atau laporan/)).toBeTruthy();
  });
  it("CurveChart: dengan data merender SVG berlabel akses dan dua garis (target dan aktual)", () => {
    const { container } = render(<CurveChart points={[{ minggu: "2026-11-02", target: 10, aktual: 5 }, { minggu: "2026-11-09", target: 30, aktual: null }, { minggu: "2026-11-16", target: 60, aktual: 40 }]} todayWeek="2026-11-09" label="Kurva S portofolio" />);
    expect(screen.getByRole("img", { name: "Kurva S portofolio" })).toBeTruthy();
    expect(container.querySelector("svg")).toBeTruthy();
    expect(container.querySelectorAll(".recharts-line").length).toBe(2);
    expect(container.textContent).toContain("Hari ini");                    // penanda minggu berjalan ada
    expect(container.textContent).toContain("100%");                        // label sumbu Y tidak terpotong menjadi "00%"
  });
  it("MonthlyBars dan GroupBars: kosong → keterangan; berisi → batang untuk target dan aktual", () => {
    render(<MonthlyBars data={[]} />);
    expect(screen.getByText(/Belum ada data bulanan/)).toBeTruthy();
    cleanup();
    const { container } = render(<GroupBars rows={[{ grup: "BARAT", aktual: 40, target: 60 }, { grup: "TIMUR", aktual: null, target: null }]} />);
    expect(container.querySelectorAll(".recharts-bar").length).toBe(2);
    cleanup();
    render(<GroupBars rows={[{ grup: "X", aktual: null, target: null }]} />);
    expect(screen.getByText(/Belum ada laporan atau target/)).toBeTruthy();
  });
  it("StatusDonut: total nol → keterangan; berisi → label akses menyebut jumlah tiap status", () => {
    render(<StatusDonut onTrack={0} warning={0} critical={0} />);
    expect(screen.getByText(/Belum ada proyek aktif/)).toBeTruthy();
    cleanup();
    render(<StatusDonut onTrack={30} warning={8} critical={4} belumLapor={150} />);
    expect(screen.getByRole("img", { name: /30 On Track, 8 Warning, 4 Critical, 150 belum dilaporkan/ })).toBeTruthy();
    cleanup();
    render(<StatusDonut onTrack={0} warning={0} critical={0} belumLapor={5} />);   // hanya proyek belum dilaporkan: tetap tampil
    expect(screen.queryByText(/Belum ada proyek aktif/)).toBeNull();
  });
});
