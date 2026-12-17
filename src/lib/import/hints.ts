/** Petunjuk di wizard impor yang bergantung pada isi berkas dan pilihan pengguna. */
export function needsUpdateHint(ringkasan: Record<string, unknown>, update: boolean): string | null {
  const mulai = Number(ringkasan.mulaiTerbaca ?? 0), target = Number(ringkasan.targetTerbaca ?? 0);
  if (update || (mulai === 0 && target === 0)) return null;
  return `Berkas memuat ${mulai} tanggal mulai dan ${target} tanggal target selesai. Proyek yang SUDAH ADA akan dilewati dan tidak menerima tanggal itu. Centang "Perbarui proyek yang sudah ada" di bawah agar tanggalnya masuk.`;
}
