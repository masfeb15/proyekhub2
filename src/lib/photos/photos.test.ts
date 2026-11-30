import { describe, expect, it } from "vitest";
import { fitWithin } from "./compress";
import { buildPhotoPath, PHOTO_PATH_RE } from "./path";
import { MAX_ATTEMPTS, processQueue, promotePending, type PhotoRecord, type PhotoStore, type Uploader } from "./queue";

describe("foto: jalur dan ukuran", () => {
  it("jalur sesuai pola database", () => {
    const p = buildPhotoPath(2269, "2026-11-25", crypto.randomUUID());
    expect(PHOTO_PATH_RE.test(p)).toBe(true);
    expect(p.startsWith("proyek/2269/2026-11/")).toBe(true);
    expect(PHOTO_PATH_RE.test("proyek/1/2026-13/" + crypto.randomUUID() + ".jpg")).toBe(false);
  });
  it("fitWithin: sisi terpanjang maks. 1600, tidak membesarkan", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(0, 10)).toEqual({ width: 0, height: 0 });
  });
});

const rec = (id: string, over: Partial<PhotoRecord> = {}): PhotoRecord => ({
  id, projectId: 7, blob: new Blob(["x"]), mime: "image/jpeg", size: 1, takenAt: "2026-11-25T00:00:00Z",
  path: `proyek/7/2026-11/${id}.jpg`, target: { type: "report", reportId: 1 }, status: "menunggu", stored: false, attempts: 0,
  createdAt: "2026-11-25T00:00:00Z", ...over,
});
function memStore(rows: PhotoRecord[]): PhotoStore & { rows: Map<string, PhotoRecord> } {
  const m = new Map(rows.map((r) => [r.id, r]));
  return { rows: m, all: async () => [...m.values()], put: async (r) => void m.set(r.id, r), delete: async (id) => void m.delete(id) };
}
const okUp = (log: string[] = []): Uploader => ({
  upload: async (p) => { log.push("up:" + p); return "ok"; },
  insertMeta: async (r) => { log.push("meta:" + r.id); return "ok"; },
});

describe("antrean foto", () => {
  it("mengunggah lalu mencatat metadata dan menghapus dari antrean", async () => {
    const log: string[] = [];
    const s = memStore([rec("a"), rec("b")]);
    const r = await processQueue(s, okUp(log));
    expect(r).toEqual({ terunggah: 2, gagal: 0, tertunda: 0 });
    expect(s.rows.size).toBe(0);
    expect(log).toEqual(["up:proyek/7/2026-11/a.jpg", "meta:a", "up:proyek/7/2026-11/b.jpg", "meta:b"]);
  });
  it("tidak memproses foto draf atau yang masih 'pending' pada draf", async () => {
    const s = memStore([rec("a", { status: "draf" }), rec("b", { target: { type: "pending", draftKey: "k" } })]);
    expect(await processQueue(s, okUp())).toEqual({ terunggah: 0, gagal: 0, tertunda: 0 });
    expect(s.rows.size).toBe(2);
  });
  it("berhenti saat offline dan tidak menaikkan percobaan", async () => {
    const s = memStore([rec("a"), rec("b")]);
    const up: Uploader = { upload: async () => { throw new Error("Failed to fetch"); }, insertMeta: async () => "ok" };
    const r = await processQueue(s, up);
    expect(r).toMatchObject({ terunggah: 0, tertunda: 2, berhenti: "offline" });
    expect(s.rows.get("a")!.attempts).toBe(0);
    expect(s.rows.get("a")!.status).toBe("menunggu");
  });
  it("tidak memulai bila perangkat offline", async () => {
    const s = memStore([rec("a")]);
    const r = await processQueue(s, okUp(), { isOnline: () => false });
    expect(r).toMatchObject({ terunggah: 0, tertunda: 1, berhenti: "offline" });
  });
  it("berkas sudah terunggah tetapi metadata gagal: percobaan berikutnya hanya mencatat metadata", async () => {
    const s = memStore([rec("a")]);
    let metaFail = true; const log: string[] = [];
    const up: Uploader = {
      upload: async (p) => { log.push("up"); return "ok"; },
      insertMeta: async () => { if (metaFail) throw new Error("izin ditolak"); log.push("meta"); return "ok"; },
    };
    let r = await processQueue(s, up);
    expect(r.tertunda).toBe(1);
    expect(s.rows.get("a")).toMatchObject({ stored: true, attempts: 1 });
    metaFail = false;
    r = await processQueue(s, up);
    expect(r.terunggah).toBe(1);
    expect(log).toEqual(["up", "meta"]);          // tidak mengunggah dua kali
  });
  it("setelah terlalu banyak galat non-jaringan, ditandai gagal dan tidak diulang otomatis", async () => {
    const s = memStore([rec("a")]);
    const up: Uploader = { upload: async () => { throw new Error("berkas ditolak"); }, insertMeta: async () => "ok" };
    for (let i = 0; i < MAX_ATTEMPTS; i++) await processQueue(s, up);
    expect(s.rows.get("a")).toMatchObject({ status: "gagal", attempts: MAX_ATTEMPTS });
    expect(await processQueue(s, up)).toEqual({ terunggah: 0, gagal: 0, tertunda: 0 });
  });
  it("promotePending mengubah foto pending menjadi siap unggah dengan target laporan", async () => {
    const s = memStore([rec("a", { target: { type: "pending", draftKey: "progres:7:w", itemKey: "k1" }, status: "draf" }), rec("b", { target: { type: "pending", draftKey: "lain" }, status: "draf" })]);
    const n = await promotePending(s, "progres:7:w", (itemKey) => ({ type: "report", reportId: 99, itemKey }));
    expect(n).toBe(1);
    expect(s.rows.get("a")).toMatchObject({ status: "menunggu", target: { type: "report", reportId: 99, itemKey: "k1" } });
    expect(s.rows.get("b")!.status).toBe("draf");
  });
});
