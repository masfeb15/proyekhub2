// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compressImage, loadImage } from "./compress";

/** Peramban tiruan: <img> yang bisa dimuat/gagal, createImageBitmap, dan kanvas dengan ukuran keluaran yang dapat diatur. */
let imgBehavior: { w: number; h: number; fail?: boolean };
let created: { w: number; h: number; q: number | undefined }[];
let sizeFor: (q: number, w: number, h: number) => number;

class FakeImage {
  naturalWidth = 0; naturalHeight = 0; onload: (() => void) | null = null; onerror: (() => void) | null = null;
  set src(_v: string) {
    queueMicrotask(() => {
      if (imgBehavior.fail) { this.onerror?.(); return; }
      this.naturalWidth = imgBehavior.w; this.naturalHeight = imgBehavior.h; this.onload?.();
    });
  }
}

beforeEach(() => {
  imgBehavior = { w: 4000, h: 3000 };
  created = [];
  sizeFor = () => 300_000;
  vi.stubGlobal("Image", FakeImage);
  URL.createObjectURL = vi.fn(() => "blob:tes");
  URL.revokeObjectURL = vi.fn();
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: vi.fn() })) as never;
  HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, cb: BlobCallback, _t?: string, q?: number) {
    created.push({ w: this.width, h: this.height, q });
    cb(new Blob(["x".repeat(sizeFor(q ?? 0.7, this.width, this.height))], { type: "image/jpeg" }));
  } as never;
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const file = new File(["x"], "a.jpg", { type: "image/jpeg" });

describe("compressImage", () => {
  it("jalur <img>: mengecilkan sisi terpanjang ke 1600 px, JPEG kualitas 0,7", async () => {
    const r = await compressImage(file);
    expect(r).toMatchObject({ width: 1600, height: 1200 });
    expect(created).toEqual([{ w: 1600, h: 1200, q: 0.7 }]);
    expect(URL.revokeObjectURL).toHaveBeenCalled();                 // sumber dilepas
  });

  it("memakai ukuran setelah orientasi (foto potret 3000×4000 → 1200×1600)", async () => {
    imgBehavior = { w: 3000, h: 4000 };
    expect(await compressImage(file)).toMatchObject({ width: 1200, height: 1600 });
  });

  it("tidak membesarkan foto kecil", async () => {
    imgBehavior = { w: 800, h: 600 };
    expect(await compressImage(file)).toMatchObject({ width: 800, height: 600 });
  });

  it("cadangan: bila <img> gagal, memakai createImageBitmap TANPA opsi (penyebab 'Type error' di Safari)", async () => {
    imgBehavior = { w: 0, h: 0, fail: true };
    const close = vi.fn();
    const cib = vi.fn(async () => ({ width: 2000, height: 1000, close }));
    vi.stubGlobal("createImageBitmap", cib);
    const r = await compressImage(file);
    expect(cib).toHaveBeenCalledTimes(1);
    expect(cib.mock.calls[0]).toHaveLength(1);                      // hanya berkas, tanpa objek opsi
    expect(r).toMatchObject({ width: 1600, height: 800 });
    expect(close).toHaveBeenCalled();
  });

  it("kedua jalur gagal: galat menjelaskan penyebab masing-masing", async () => {
    imgBehavior = { w: 0, h: 0, fail: true };
    vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new TypeError("Type error"); }));
    await expect(loadImage(file)).rejects.toThrow(/gambar tidak dapat dimuat.*TypeError: Type error/s);
  });

  it("hasil terlalu besar: kualitas dan ukuran diturunkan bertahap sampai muat", async () => {
    sizeFor = (q, w) => (w > 1000 ? 12_000_000 : 5_000_000);
    const r = await compressImage(file, { maxBytes: 10_000_000 });
    expect(r.blob.size).toBeLessThanOrEqual(10_000_000);
    expect(created.length).toBeGreaterThan(1);
    expect(created[1].q).toBeLessThan(created[0].q!);
    expect(created[1].w).toBeLessThan(created[0].w);
  });

  it("tidak pernah muat: galat 'terlalu besar'", async () => {
    sizeFor = () => 50_000_000;
    await expect(compressImage(file, { maxBytes: 1000 })).rejects.toThrow(/terlalu besar/);
  });

  it("kanvas tidak tersedia atau pengodean JPEG gagal: galat jelas", async () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    await expect(compressImage(file)).rejects.toThrow(/Kanvas tidak tersedia/);
    HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: vi.fn() })) as never;
    HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) { cb(null); } as never;
    await expect(compressImage(file)).rejects.toThrow(/JPEG/);
  });
});
