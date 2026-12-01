/** Jalur berkas foto di Storage; harus cocok dengan pola yang divalidasi database (migrasi 0006). */
export const PHOTO_PATH_RE = /^proyek\/[0-9]{1,18}\/[0-9]{4}-(0[1-9]|1[0-2])\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
/** Format yang diizinkan bucket (migrasi 0006). */
export const ALLOWED_PHOTO_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

export function extForMime(mime: string): "jpg" | "png" | "webp" {
  return mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
}

export function buildPhotoPath(projectId: number, dateIso: string, uuid: string, ext = "jpg"): string {
  const ym = dateIso.slice(0, 7);
  return `proyek/${projectId}/${ym}/${uuid}.${ext}`;
}
