import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GanttChart } from "./gantt-chart";
import type { GAct, GMs } from "@/lib/schedule/gantt";

const act = (o: Partial<GAct> & { id: number }): GAct => ({ nama: `Aktivitas ${o.id}`, urutan: o.id, rencana_mulai: "2026-12-01", rencana_selesai: "2026-12-10", aktual_mulai: null, aktual_selesai: null, persen_selesai: 0, status: "belum_mulai", ...o });

describe("GanttChart (SVG di server)", () => {
  it("tanpa data tidak merender apa pun", () => {
    expect(renderToStaticMarkup(<GanttChart activities={[]} milestones={[]} today="2026-12-15" />)).toBe("");
  });
  it("menggambar batang rencana, bagian selesai berwarna status, garis aktual, milestone, dan garis hari ini", () => {
    const ms: GMs[] = [{ id: 1, nama: "Uji tekan", tanggal: "2026-12-20", tercapai: false, status: "akan_datang" }];
    const html = renderToStaticMarkup(<GanttChart activities={[act({ id: 1, persen_selesai: 50, aktual_mulai: "2026-12-02", status: "terlambat" }), act({ id: 2, status: "selesai", persen_selesai: 100, aktual_mulai: "2026-12-02", aktual_selesai: "2026-12-05" })]} milestones={ms} today="2026-12-15" />);
    expect(html).toContain('role="img"');
    expect(html).toContain("Diagram Gantt: 2 aktivitas dan 1 milestone");
    expect(html).toContain("Aktivitas 1");
    expect(html).toContain('fill="#B91C1C"');                 // bagian selesai berwarna terlambat
    expect(html).toContain('fill="#15803D"');                 // aktivitas selesai berwarna hijau
    expect(html).toContain("<polygon");                       // milestone
    expect(html).toContain("Hari ini");
    expect((html.match(/<rect /g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect(html).toContain("Terlambat");                      // legenda
  });
  it("nama panjang dipotong tetapi lengkap pada <title> (aksesibilitas)", () => {
    const html = renderToStaticMarkup(<GanttChart activities={[act({ id: 1, nama: "Instalasi pipa tembaga medical gas lantai 3 sayap barat" })]} milestones={[]} today="2026-12-15" />);
    expect(html).toContain("Instalasi pipa tembaga medical gas lantai 3 sayap barat</title>");
    expect(html).toContain("…");
  });
});
