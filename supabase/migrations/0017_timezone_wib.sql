-- =====================================================================
-- 0017_timezone_wib.sql  —  Project Controller (Tonggak 5A, perbaikan zona waktu)
-- Masalah: database memakai UTC, sedangkan tim lapangan dan aplikasi memakai WIB (UTC+7). Antara 00.00 dan 07.00 WIB,
-- "hari ini" di database masih kemarin: catatan lapangan tercatat pada tanggal kemarin, dan pada Senin dini hari
-- "minggu berjalan" di database masih minggu lalu (memengaruhi target dan Dashboard).
-- Perbaikan: (1) bawaan tanggal kolom date memakai tanggal WIB; (2) zona waktu database diatur ke Asia/Jakarta
-- sehingga current_date pada seluruh fungsi dan tampilan mengikuti tanggal WIB.
-- Catatan: pengaturan zona waktu database berlaku untuk koneksi BARU. Koneksi lama berganti dengan sendirinya;
-- untuk segera berlaku, mulai ulang proyek (Settings > General > Restart project). Waktu (timestamptz) tidak berubah.
-- Prasyarat: 0001-0016 sudah berhasil dijalankan.
-- =====================================================================

alter table public.field_notes alter column tanggal set default (timezone('Asia/Jakarta', now()))::date;
alter table public.boq_versions alter column tgl_berlaku set default (timezone('Asia/Jakarta', now()))::date;

do $$
begin
  execute format('alter database %I set timezone to %L', current_database(), 'Asia/Jakarta');
end $$;
