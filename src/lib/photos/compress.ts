/** Kompresi foto di perangkat sebelum diunggah: sisi terpanjang maks. 1600 px, JPEG ±70% (±200-400 KB). */

export const MAX_SIDE = 1600;
export const JPEG_QUALITY = 0.7;

export function fitWithin(w: number, h: number, max = MAX_SIDE): { width: number; height: number } {
  if (w <= 0 || h <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

export interface Compressed { blob: Blob; width: number; height: number }

/** Hanya untuk peramban. Menghormati orientasi EXIF (foto kamera HP). */
export async function compressImage(file: Blob, opts: { max?: number; quality?: number; maxBytes?: number } = {}): Promise<Compressed> {
  const max = opts.max ?? MAX_SIDE;
  let quality = opts.quality ?? JPEG_QUALITY;
  const maxBytes = opts.maxBytes ?? 10 * 1024 * 1024;
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
  try {
    let side = max;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { width, height } = fitWithin(bmp.width, bmp.height, side);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Kanvas tidak tersedia");
      ctx.drawImage(bmp, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
      if (!blob) throw new Error("Foto tidak dapat diproses");
      if (blob.size <= maxBytes) return { blob, width, height };
      quality = Math.max(0.4, quality - 0.1);
      side = Math.round(side * 0.8);
    }
    throw new Error("Foto terlalu besar setelah dikompres");
  } finally {
    bmp.close();
  }
}
