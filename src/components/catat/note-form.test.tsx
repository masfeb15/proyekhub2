// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupBrowser } from "@/test/helpers";
import { idbPhotoStore } from "@/lib/photos/idb-store";
import { loadDraft, noteKey, saveDraft } from "@/lib/catat/drafts";

const insert = vi.fn();
const online = { value: true };
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ from: () => ({ insert }) }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("./photo-queue-provider", () => ({ usePhotoQueue: () => ({ online: online.value, menunggu: 0, gagal: 0, flush: vi.fn(async () => {}), refresh: vi.fn(async () => {}) }) }));

import { NoteForm } from "./note-form";

const ok = (id = 77) => ({ select: () => ({ single: () => Promise.resolve({ data: { id }, error: null }) }) });
const fail = (code: string, message: string) => ({ select: () => ({ single: () => Promise.resolve({ data: null, error: { code, message } }) }) });

beforeEach(() => { setupBrowser(); insert.mockReset(); online.value = true; });
afterEach(() => cleanup());

describe("NoteForm", () => {
  it("kendala: judul wajib; mengirim prioritas; draf dihapus; foto pending menjadi target catatan", async () => {
    const user = userEvent.setup();
    insert.mockReturnValue(ok(77));
    await idbPhotoStore.put({ id: "p1", projectId: 7, blob: new Blob(["x"]), mime: "image/jpeg", size: 1, takenAt: "", path: "proyek/7/2026-11/p1.jpg", target: { type: "pending", draftKey: noteKey(7, "kendala") }, status: "draf", stored: false, attempts: 0, createdAt: "" });
    render(<NoteForm projectId={7} jenis="kendala" />);
    await user.click(screen.getByRole("button", { name: "Simpan kendala" }));       // judul kosong (atribut required memblokir di peramban; di sini divalidasi juga)
    await user.type(screen.getByPlaceholderText(/Pasokan pipa/), "Pasokan pipa tertunda");
    await user.selectOptions(screen.getByRole("combobox"), "tinggi");
    await user.type(screen.getByRole("textbox", { name: /Keterangan/ }), "menunggu supplier");
    await user.click(screen.getByRole("button", { name: "Simpan kendala" }));
    await waitFor(() => expect(insert).toHaveBeenCalledTimes(1));
    expect(insert).toHaveBeenCalledWith({ project_id: 7, jenis: "kendala", judul: "Pasokan pipa tertunda", isi: "menunggu supplier", prioritas: "tinggi" });
    expect(await screen.findByText("Kendala dicatat")).toBeTruthy();
    expect(await loadDraft(noteKey(7, "kendala"))).toBeUndefined();
    expect((await idbPhotoStore.all())[0]).toMatchObject({ status: "menunggu", target: { type: "note", noteId: 77 } });
  });

  it("catatan biasa: prioritas tidak dikirim (null)", async () => {
    const user = userEvent.setup();
    insert.mockReturnValue(ok(78));
    render(<NoteForm projectId={7} jenis="catatan" />);
    expect(screen.queryByText("Prioritas")).toBeNull();
    await user.type(screen.getByPlaceholderText(/Progres instalasi/), "Instalasi lantai 3 selesai");
    await user.click(screen.getByRole("button", { name: "Simpan catatan" }));
    await waitFor(() => expect(insert).toHaveBeenCalled());
    expect(insert.mock.calls[0][0]).toMatchObject({ jenis: "catatan", prioritas: null, isi: null });
  });

  it("memulihkan draf dari perangkat", async () => {
    await saveDraft({ key: noteKey(7, "kendala"), kind: "note", projectId: 7, jenis: "kendala", judul: "Draf lama", isi: "isi", prioritas: "tinggi", savedAt: "" });
    render(<NoteForm projectId={7} jenis="kendala" />);
    expect(await screen.findByText(/Draf dipulihkan/)).toBeTruthy();
    expect((screen.getByPlaceholderText(/Pasokan pipa/) as HTMLInputElement).value).toBe("Draf lama");
  });

  it("galat jaringan dan izin ditampilkan dengan pesan ramah; draf tidak hilang", async () => {
    const user = userEvent.setup();
    insert.mockReturnValueOnce(fail("", "TypeError: Failed to fetch"));
    render(<NoteForm projectId={7} jenis="kendala" />);
    await user.type(screen.getByPlaceholderText(/Pasokan pipa/), "Judul");
    await user.click(screen.getByRole("button", { name: "Simpan kendala" }));
    expect(await screen.findByText(/Tidak ada koneksi/)).toBeTruthy();
    insert.mockReturnValueOnce(fail("42501", "row-level security"));
    await user.click(screen.getByRole("button", { name: "Simpan kendala" }));
    expect(await screen.findByText(/tidak memiliki izin/)).toBeTruthy();
    await waitFor(async () => expect(await loadDraft(noteKey(7, "kendala"))).toBeTruthy(), { timeout: 2000 });
  });

  it("offline: tombol simpan nonaktif", async () => {
    online.value = false;
    render(<NoteForm projectId={7} jenis="catatan" />);
    expect((screen.getByRole("button", { name: "Simpan catatan" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
