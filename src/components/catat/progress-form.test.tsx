// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chain, setupBrowser } from "@/test/helpers";
import { idbPhotoStore } from "@/lib/photos/idb-store";
import { listDrafts, loadDraft, progressKey, saveDraft, type ProgressDraft } from "@/lib/catat/drafts";
import type { ProgressFormData } from "@/lib/catat/queries";
import type { PhotoRecord } from "@/lib/photos/queue";

const rpc = vi.fn();
const from = vi.fn();
const online = { value: true };
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc, from }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));
vi.mock("./photo-queue-provider", () => ({ usePhotoQueue: () => ({ online: online.value, menunggu: 0, gagal: 0, flush: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }) }));

import { ProgressForm } from "./progress-form";

const data: ProgressFormData = {
  project: { id: 7, kode: "11480156", nama: "RS Contoh", lifecycle_status: "in_progress" },
  week: "2026-11-23", weeks: ["2026-11-23"], versionId: 1,
  sections: [{ id: 1, nomor: "I", nama: "INSTALASI" }],
  items: [
    { item_key: "a", kode: "I.1", uraian: "Pipa tembaga", bobot: 40, section_id: 1, dasar: 50, prev: 50, satuan: "m" },
    { item_key: "b", kode: "I.2", uraian: "Valve", bobot: 60, section_id: 1, dasar: 10, prev: 10, satuan: "bh" },
  ],
  existing: null, target: 30, prevTotal: 26,
};
const key = progressKey(7, "2026-11-23");

beforeEach(() => { setupBrowser(); rpc.mockReset(); from.mockReset(); online.value = true; });
afterEach(() => cleanup());

const row = (kode: string) => screen.getByText(kode).closest("li") as HTMLElement;

describe("ProgressForm", () => {
  it("menampilkan total awal, target, dan deviasi dari data", async () => {
    render(<ProgressForm data={data} />);
    expect(screen.getByText("26,00%")).toBeTruthy();
    expect(screen.getByText(/Target 30,0%/)).toBeTruthy();
    expect(screen.getByText(/−4,0 poin/)).toBeTruthy();
    expect(screen.getByText("0 item diubah")).toBeTruthy();
  });

  it("tombol +5 menaikkan persen, total, dan menyimpan draf otomatis ke perangkat", async () => {
    const user = userEvent.setup();
    render(<ProgressForm data={data} />);
    await user.click(within(row("I.1 · bobot 40,00%")).getByLabelText("Tambah 5 persen"));
    expect(screen.getByText("28,00%")).toBeTruthy();                 // 0,4×55 + 0,6×10
    expect(screen.getByText("1 item diubah")).toBeTruthy();
    await waitFor(async () => expect((await loadDraft<ProgressDraft>(key))?.changes).toEqual({ a: { percent: 55 } }), { timeout: 2000 });
  });

  it("mengetik persen langsung (format koma) dan menekan Enter", async () => {
    const user = userEvent.setup();
    render(<ProgressForm data={data} />);
    const input = screen.getByLabelText("Persen I.2");
    await user.clear(input);
    await user.type(input, "37,5{Enter}");
    expect(screen.getByText("42,50%")).toBeTruthy();               // 0,4×50 + 0,6×37,5
    expect(screen.getByText("1 item diubah")).toBeTruthy();
  });

  it("persen turun tanpa catatan ditolak (tidak memanggil database); dengan catatan dikirim", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: 501, error: null });
    render(<ProgressForm data={data} />);
    await user.click(within(row("I.1 · bobot 40,00%")).getByLabelText("Kurangi 5 persen"));
    expect(screen.getAllByText(/isi catatan alasannya/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: /Kirim \(1\)/ }));
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.getAllByRole("alert").some((a) => /I\.1/.test(a.textContent ?? ""))).toBe(true);

    await user.type(within(row("I.1 · bobot 40,00%")).getByPlaceholderText(/Alasan persen turun/), "koreksi opname");
    await user.click(screen.getByRole("button", { name: /Kirim \(1\)/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    expect(rpc).toHaveBeenCalledWith("fn_submit_progress_report", {
      p_project_id: 7, p_tanggal_minggu: "2026-11-23", p_items: [{ item_key: "a", percent: 45, catatan: "koreksi opname" }], p_catatan: null, p_expected_updated_at: null,
    });
    expect(await screen.findByText("Laporan terkirim")).toBeTruthy();
    expect(await loadDraft(key)).toBeUndefined();                    // draf dihapus setelah terkirim
  });

  it("memulihkan draf dari perangkat dan memperingatkan bila laporan server berubah sejak itu", async () => {
    await saveDraft({ key, kind: "progres", projectId: 7, week: "2026-11-23", changes: { b: { percent: 40 } }, catatan: "hujan", baseUpdatedAt: "2026-11-22T01:00:00+00:00", savedAt: "" });
    render(<ProgressForm data={{ ...data, existing: { id: 9, updatedAt: "2026-11-23T05:00:00+00:00", catatan: null } }} />);
    expect(await screen.findByText(/Draf dipulihkan/)).toBeTruthy();
    expect(screen.getByText(/berubah sejak draf dimulai/)).toBeTruthy();
    expect(screen.getByText("44,00%")).toBeTruthy();                 // b dipulihkan 40%: 0,4×50 + 0,6×40
  });

  it("konflik: dialog muncul, 'muat data terbaru' mempertahankan perubahan dan memakai nilai server sebagai dasar baru", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: null, error: { code: "PC409", message: "KONFLIK: laporan minggu ini sudah diubah" } });
    from.mockImplementation((t: string) => t === "progress_reports"
      ? chain({ data: { id: 9, updated_at: "2026-11-23T09:00:00+00:00" } })
      : chain({ data: [{ item_key: "a", percent_complete: 70 }, { item_key: "b", percent_complete: 10 }] }));
    render(<ProgressForm data={data} />);
    await user.click(within(row("I.2 · bobot 60,00%")).getByLabelText("Tambah 5 persen"));
    await user.click(screen.getByRole("button", { name: /Kirim \(1\)/ }));
    expect(await screen.findByRole("dialog", { name: "Konflik laporan" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Muat data terbaru/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText(/Data terbaru dimuat/)).toBeTruthy();
    expect(screen.getByText(/tersimpan 70%/)).toBeTruthy();          // item a kini 70% di server
    expect(screen.getByText("1 item diubah")).toBeTruthy();          // perubahan b tetap
    // kirim ulang memakai updated_at terbaru
    rpc.mockResolvedValue({ data: 501, error: null });
    await user.click(screen.getByRole("button", { name: /Kirim \(1\)/ }));
    await waitFor(() => expect(rpc).toHaveBeenLastCalledWith("fn_submit_progress_report", expect.objectContaining({ p_expected_updated_at: "2026-11-23T09:00:00+00:00" })));
  });

  it("offline: tombol kirim nonaktif dan ada pesan; draf tetap tersimpan", async () => {
    online.value = false;
    const user = userEvent.setup();
    render(<ProgressForm data={data} />);
    expect(screen.getByText(/Anda sedang offline/)).toBeTruthy();
    await user.click(within(row("I.1 · bobot 40,00%")).getByLabelText("Tambah 5 persen"));
    expect((screen.getByRole("button", { name: /Kirim \(1\)/ }) as HTMLButtonElement).disabled).toBe(true);
    await waitFor(async () => expect(await listDrafts()).toHaveLength(1), { timeout: 2000 });
  });

  it("galat jaringan saat kirim: pesan ramah, draf tidak hilang", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: null, error: { code: "", message: "TypeError: Failed to fetch" } });
    render(<ProgressForm data={data} />);
    await user.click(within(row("I.1 · bobot 40,00%")).getByLabelText("Tambah 5 persen"));
    await user.click(screen.getByRole("button", { name: /Kirim \(1\)/ }));
    expect(await screen.findByText(/Tidak ada koneksi/)).toBeTruthy();
    await waitFor(async () => expect(await loadDraft(key)).toBeTruthy(), { timeout: 2000 });
  });

  it("foto pada draf menjadi siap unggah dengan target laporan setelah terkirim", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: 501, error: null });
    const rec: PhotoRecord = { id: "f1", projectId: 7, blob: new Blob(["x"]), mime: "image/jpeg", size: 1, takenAt: "2026-11-23T01:00:00Z", path: "proyek/7/2026-11/f1.jpg", target: { type: "pending", draftKey: key, itemKey: "a" }, status: "draf", stored: false, attempts: 0, createdAt: "" };
    await idbPhotoStore.put(rec);
    render(<ProgressForm data={data} />);
    await user.click(within(row("I.1 · bobot 40,00%")).getByLabelText("Tambah 5 persen"));
    await user.click(screen.getByRole("button", { name: /Kirim \(1\)/ }));
    await screen.findByText("Laporan terkirim");
    const all = await idbPhotoStore.all();
    expect(all[0]).toMatchObject({ status: "menunggu", target: { type: "report", reportId: 501, itemKey: "a" } });
  });

  it("kirim tanpa perubahan memakai label khusus dan mengirim larik kosong", async () => {
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: 502, error: null });
    render(<ProgressForm data={data} />);
    await user.click(screen.getByRole("button", { name: "Kirim tanpa perubahan" }));
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_items: [] });
  });

  it("pencarian dan 'hanya yang diubah' menyaring item", async () => {
    const user = userEvent.setup();
    render(<ProgressForm data={data} />);
    await user.type(screen.getByLabelText("Cari item"), "valve");
    expect(screen.queryByText("I.1 · bobot 40,00%")).toBeNull();
    expect(screen.getByText("I.2 · bobot 60,00%")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Cari item"), { target: { value: "" } });
    await user.click(screen.getByLabelText("Hanya yang diubah"));
    expect(screen.getByText(/Tidak ada item yang cocok/)).toBeTruthy();
  });
});
