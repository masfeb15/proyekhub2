// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupBrowser } from "@/test/helpers";
import { idbPhotoStore } from "@/lib/photos/idb-store";
import { PHOTO_PATH_RE } from "@/lib/photos/path";

const flush = vi.fn(async () => {});
const compress = vi.fn(async (_f: Blob) => ({ blob: new Blob(["jpeg"], { type: "image/jpeg" }), width: 800, height: 600 }));
vi.mock("./photo-queue-provider", () => ({ usePhotoQueue: () => ({ online: true, menunggu: 0, gagal: 0, flush, refresh: vi.fn(async () => {}) }) }));
vi.mock("@/lib/photos/compress", () => ({ compressImage: (f: Blob) => compress(f) }));

import { PhotoPicker } from "./photo-picker";

beforeEach(() => { setupBrowser(); flush.mockClear(); compress.mockClear(); let n = 0; vi.spyOn(globalThis.crypto, "randomUUID").mockImplementation(() => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const file = (name = "a.jpg", type = "image/jpeg") => new File(["x"], name, { type });
const input = (c: HTMLElement, i = 0) => c.querySelectorAll('input[type="file"]')[i] as HTMLInputElement;

describe("PhotoPicker", () => {
  it("foto pada draf: dikompres, disimpan di perangkat sebagai 'pending', dengan jalur sah dan pratinjau", async () => {
    const user = userEvent.setup();
    const { container } = render(<PhotoPicker projectId={7} draftKey="progres:7:w" itemKey="a" />);
    await user.upload(input(container), file());
    await waitFor(async () => expect(await idbPhotoStore.all()).toHaveLength(1));
    const [r] = await idbPhotoStore.all();
    expect(compress).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ projectId: 7, status: "draf", target: { type: "pending", draftKey: "progres:7:w", itemKey: "a" }, mime: "image/jpeg", stored: false });
    expect(PHOTO_PATH_RE.test(r.path)).toBe(true);
    expect(flush).not.toHaveBeenCalled();                      // belum diunggah sebelum laporan terkirim
    expect(await screen.findByAltText("Foto terlampir")).toBeTruthy();
  });

  it("hapus foto dari draf", async () => {
    const user = userEvent.setup();
    const { container } = render(<PhotoPicker projectId={7} draftKey="k" />);
    await user.upload(input(container), file());
    await screen.findByAltText("Foto terlampir");
    await user.click(screen.getByLabelText("Hapus foto"));
    await waitFor(async () => expect(await idbPhotoStore.all()).toHaveLength(0));
  });

  it("foto langsung (tanpa draf) masuk antrean 'menunggu' dan memicu unggah", async () => {
    const user = userEvent.setup();
    const { container } = render(<PhotoPicker projectId={7} directTarget={{ type: "project" }} />);
    await user.upload(input(container, 1), [file("1.jpg"), file("2.jpg")]);
    await waitFor(async () => expect(await idbPhotoStore.all()).toHaveLength(2));
    const all = await idbPhotoStore.all();
    expect(all.every((r) => r.status === "menunggu" && r.target.type === "project")).toBe(true);
    expect(new Set(all.map((r) => r.path)).size).toBe(2);
    expect(flush).toHaveBeenCalled();
  });

  it("berkas bukan gambar ditolak dengan pesan", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { container } = render(<PhotoPicker projectId={7} draftKey="k" />);
    await user.upload(input(container), file("x.pdf", "application/pdf"));
    expect(await screen.findByText(/Hanya berkas gambar/)).toBeTruthy();
    expect(await idbPhotoStore.all()).toHaveLength(0);
  });

  it("kompresi gagal (mis. Safari): berkas asli JPEG tetap disimpan dengan pesan, bukan hilang", async () => {
    compress.mockRejectedValueOnce(new TypeError("Type error"));
    const user = userEvent.setup();
    const { container } = render(<PhotoPicker projectId={7} draftKey="k" />);
    await user.upload(input(container), file("kamera.jpg", "image/jpeg"));
    expect(await screen.findByText(/Foto disimpan tanpa kompresi/)).toBeTruthy();
    await waitFor(async () => expect(await idbPhotoStore.all()).toHaveLength(1));
    const [r] = await idbPhotoStore.all();
    expect(r).toMatchObject({ mime: "image/jpeg", status: "draf" });
    expect(PHOTO_PATH_RE.test(r.path) && r.path.endsWith(".jpg")).toBe(true);
  });

  it("kompresi gagal pada PNG: berkas asli disimpan dengan ekstensi png", async () => {
    compress.mockRejectedValueOnce(new Error("x"));
    const user = userEvent.setup();
    const { container } = render(<PhotoPicker projectId={7} draftKey="k" />);
    await user.upload(input(container), file("layar.png", "image/png"));
    await waitFor(async () => expect(await idbPhotoStore.all()).toHaveLength(1));
    const [r] = await idbPhotoStore.all();
    expect(r.mime).toBe("image/png");
    expect(PHOTO_PATH_RE.test(r.path) && r.path.endsWith(".png")).toBe(true);
  });

  it("kompresi gagal pada HEIC: pesan petunjuk pengaturan kamera iPhone, tidak menyimpan", async () => {
    compress.mockRejectedValueOnce(new Error("x"));
    const user = userEvent.setup({ applyAccept: false });
    const { container } = render(<PhotoPicker projectId={7} draftKey="k" />);
    await user.upload(input(container), file("foto.heic", "image/heic"));
    expect(await screen.findByText(/Paling Kompatibel/)).toBeTruthy();
    expect(await idbPhotoStore.all()).toHaveLength(0);
  });

  it("kompresi gagal dan berkas asli terlalu besar: ditolak", async () => {
    compress.mockRejectedValueOnce(new Error("x"));
    const big = new File(["x"], "besar.jpg", { type: "image/jpeg" });
    Object.defineProperty(big, "size", { value: 20 * 1024 * 1024 });
    const user = userEvent.setup();
    const { container } = render(<PhotoPicker projectId={7} draftKey="k" />);
    await user.upload(input(container), big);
    expect(await screen.findByText(/terlalu besar/)).toBeTruthy();
    expect(await idbPhotoStore.all()).toHaveLength(0);
  });
});
