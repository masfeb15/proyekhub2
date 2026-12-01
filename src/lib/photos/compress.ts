/** Kompresi foto di perangkat sebelum diunggah: sisi terpanjang maks. 1600 px, JPEG ±70% (±200-400 KB). */

export const MAX_SIDE = 1600;
export const JPEG_QUALITY = 0.7;

export function fitWithin(w: number, h: number, max = MAX_SIDE): { width: number; height: number } {
  if (w <= 0 || h <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

export interface Compressed { blob: Blob; width: number; height: number }
export interface Loaded { source: CanvasImageSource; width: number; height: number; release: () => void }

const describe = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/**
 * Membaca gambar ke sumber kanvas. Urutan dipilih demi kompatibilitas (termasuk Safari iOS):
 * 1) elemen <img> — peramban modern menerapkan orientasi EXIF sendiri sehingga foto kamera HP tidak miring;
 * 2) createImageBitmap TANPA opsi (opsi imageOrientation memicu "Type error" di sebagian versi Safari).
 */
export async function loadImage(file: Blob): Promise<Loaded> {
  const errors: string[] = [];
  if (typeof Image !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("gambar tidak dapat dimuat"));
        img.src = url;
      });
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
      }
      errors.push("ukuran gambar nol");
    } catch (e) {
      errors.push(describe(e));
    }
    URL.revokeObjectURL(url);
  }
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file);
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
    } catch (e) {
      errors.push(describe(e));
    }
  }
  throw new Error(`Gambar tidak dapat dibaca (${errors.join("; ") || "tidak didukung peramban ini"})`);
}

/** Hanya untuk peramban. */
export async function compressImage(file: Blob, opts: { max?: number; quality?: number; maxBytes?: number } = {}): Promise<Compressed> {
  const max = opts.max ?? MAX_SIDE;
  let quality = opts.quality ?? JPEG_QUALITY;
  const maxBytes = opts.maxBytes ?? 10 * 1024 * 1024;
  const img = await loadImage(file);
  try {
    let side = max;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { width, height } = fitWithin(img.width, img.height, side);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Kanvas tidak tersedia");
      ctx.drawImage(img.source, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
      if (!blob) throw new Error("Foto tidak dapat dikodekan menjadi JPEG");
      if (blob.size <= maxBytes) return { blob, width, height };
      quality = Math.max(0.4, quality - 0.1);
      side = Math.round(side * 0.8);
    }
    throw new Error("Foto terlalu besar setelah dikompres");
  } finally {
    img.release();
  }
}
