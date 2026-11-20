/** Hanya izinkan jalur internal agar parameter ?next= tidak bisa dipakai mengalihkan ke situs lain. */
export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (value.startsWith("/login")) return "/";
  return value;
}
