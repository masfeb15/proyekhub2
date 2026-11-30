/** Antrean unggah foto: mesin status murni dengan penyimpanan dan pengunggah yang disuntikkan (dapat diuji tanpa peramban). */

export type PhotoTarget =
  | { type: "project" }
  | { type: "note"; noteId: number }
  | { type: "report"; reportId: number; itemKey?: string }
  | { type: "pending"; draftKey: string; itemKey?: string };   // menunggu laporan/catatan terkirim

export interface PhotoRecord {
  id: string;
  projectId: number;
  blob: Blob | null;
  mime: string;
  size: number;
  takenAt: string;
  path: string;
  target: PhotoTarget;
  status: "draf" | "menunggu" | "gagal";
  stored: boolean;              // berkas sudah ada di Storage (tinggal mencatat metadata)
  attempts: number;
  lastError?: string;
  createdAt: string;
}

export interface PhotoStore {
  all(): Promise<PhotoRecord[]>;
  put(r: PhotoRecord): Promise<void>;
  delete(id: string): Promise<void>;
}
export interface Uploader {
  /** Mengunggah berkas; "exists" bila jalur itu sudah ada (unggahan sebelumnya berhasil). Melempar bila gagal. */
  upload(path: string, blob: Blob, mime: string): Promise<"ok" | "exists">;
  /** Mencatat metadata lampiran; melempar bila gagal. Duplikat jalur dianggap berhasil oleh pemanggil. */
  insertMeta(r: PhotoRecord): Promise<"ok" | "duplicate">;
}

export const MAX_ATTEMPTS = 5;

export function isNetworkError(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e);
  return /failed to fetch|network|networkerror|load failed|timeout|timed out|offline|fetch failed/i.test(m);
}

export interface QueueSummary { terunggah: number; gagal: number; tertunda: number; berhenti?: "offline" }

/** Memproses semua foto berstatus "menunggu" satu per satu. Berhenti seketika saat terdeteksi tidak ada jaringan. */
export async function processQueue(store: PhotoStore, up: Uploader, opts: { isOnline?: () => boolean } = {}): Promise<QueueSummary> {
  const isOnline = opts.isOnline ?? (() => true);
  const all = await store.all();
  const queue = all.filter((r) => r.status === "menunggu" && r.target.type !== "pending");
  const sum: QueueSummary = { terunggah: 0, gagal: 0, tertunda: 0 };
  for (let i = 0; i < queue.length; i++) {
    const r = queue[i];
    if (!isOnline()) { sum.berhenti = "offline"; sum.tertunda += queue.length - i; break; }
    try {
      if (!r.stored) {
        if (!r.blob) throw new Error("Berkas foto tidak ditemukan di perangkat");
        await up.upload(r.path, r.blob, r.mime);
        r.stored = true;
        await store.put(r);
      }
      await up.insertMeta(r);              // "duplicate" juga berarti sudah tercatat
      await store.delete(r.id);
      sum.terunggah++;
    } catch (e) {
      if (isNetworkError(e)) {
        r.lastError = "Menunggu jaringan";
        await store.put(r);
        sum.berhenti = "offline";
        sum.tertunda += queue.length - i;
        break;
      }
      r.attempts += 1;
      r.lastError = e instanceof Error ? e.message : String(e);
      if (r.attempts >= MAX_ATTEMPTS) { r.status = "gagal"; sum.gagal++; } else sum.tertunda++;
      await store.put(r);
    }
  }
  return sum;
}

/** Mengubah foto "pending" milik draf menjadi siap diunggah setelah laporan/catatan berhasil dikirim. */
export async function promotePending(store: PhotoStore, draftKey: string, resolve: (itemKey?: string) => PhotoTarget): Promise<number> {
  const all = await store.all();
  let n = 0;
  for (const r of all) {
    if (r.target.type === "pending" && r.target.draftKey === draftKey) {
      r.target = resolve(r.target.itemKey);
      r.status = "menunggu";
      await store.put(r);
      n++;
    }
  }
  return n;
}
