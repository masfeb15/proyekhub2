-- =====================================================================
-- work_calendar_2026_2027.sql  —  data awal kalender kerja
-- Sumber: SKB 3 Menteri tentang Hari Libur Nasional dan Cuti Bersama
--   * Tahun 2026: No. 1497/2025 (Menag), 2/2025 (Menaker), 5/2025 (MenPANRB), ditetapkan 19 Sep 2025
--   * Tahun 2027: No. 1205/2026 (Menag), 3/2026 (Menaker), 2/2026 (MenPANRB), ditetapkan 15 Sep 2026
-- 2026: 17 hari libur nasional + 8 cuti bersama. 2027: 18 hari libur nasional + 8 cuti bersama.
-- CATATAN: tanggal 1 Ramadan, Idulfitri, dan Iduladha ditetapkan dengan Keputusan Menteri Agama;
-- jika ada perubahan resmi, ubah barisnya di tabel work_calendar (halaman Pengaturan).
-- Aman dijalankan ulang (upsert). Jalankan dengan role postgres.
-- =====================================================================
insert into public.work_calendar (tanggal, keterangan, jenis) values
  ('2026-01-01', 'Tahun Baru 2026 Masehi', 'libur_nasional'),
  ('2026-01-16', 'Isra Mikraj Nabi Muhammad SAW', 'libur_nasional'),
  ('2026-02-16', 'Cuti Bersama Tahun Baru Imlek 2577', 'cuti_bersama'),
  ('2026-02-17', 'Tahun Baru Imlek 2577 Kongzili', 'libur_nasional'),
  ('2026-03-18', 'Cuti Bersama Hari Suci Nyepi', 'cuti_bersama'),
  ('2026-03-19', 'Hari Suci Nyepi (Tahun Baru Saka 1948)', 'libur_nasional'),
  ('2026-03-20', 'Cuti Bersama Idulfitri 1447 H', 'cuti_bersama'),
  ('2026-03-21', 'Idulfitri 1447 H', 'libur_nasional'),
  ('2026-03-22', 'Idulfitri 1447 H', 'libur_nasional'),
  ('2026-03-23', 'Cuti Bersama Idulfitri 1447 H', 'cuti_bersama'),
  ('2026-03-24', 'Cuti Bersama Idulfitri 1447 H', 'cuti_bersama'),
  ('2026-04-03', 'Wafat Yesus Kristus', 'libur_nasional'),
  ('2026-04-05', 'Kebangkitan Yesus Kristus (Paskah)', 'libur_nasional'),
  ('2026-05-01', 'Hari Buruh Internasional', 'libur_nasional'),
  ('2026-05-14', 'Kenaikan Yesus Kristus', 'libur_nasional'),
  ('2026-05-15', 'Cuti Bersama Kenaikan Yesus Kristus', 'cuti_bersama'),
  ('2026-05-27', 'Iduladha 1447 H', 'libur_nasional'),
  ('2026-05-28', 'Cuti Bersama Iduladha 1447 H', 'cuti_bersama'),
  ('2026-05-31', 'Hari Raya Waisak 2570 BE', 'libur_nasional'),
  ('2026-06-01', 'Hari Lahir Pancasila', 'libur_nasional'),
  ('2026-06-16', 'Tahun Baru Islam 1448 H', 'libur_nasional'),
  ('2026-08-17', 'Proklamasi Kemerdekaan RI', 'libur_nasional'),
  ('2026-08-25', 'Maulid Nabi Muhammad SAW', 'libur_nasional'),
  ('2026-12-24', 'Cuti Bersama Kelahiran Yesus Kristus', 'cuti_bersama'),
  ('2026-12-25', 'Kelahiran Yesus Kristus', 'libur_nasional'),
  ('2027-01-01', 'Tahun Baru 2027 Masehi', 'libur_nasional'),
  ('2027-01-05', 'Isra Mikraj Nabi Muhammad SAW 1448 H', 'libur_nasional'),
  ('2027-02-05', 'Cuti Bersama Tahun Baru Imlek 2578', 'cuti_bersama'),
  ('2027-02-06', 'Tahun Baru Imlek 2578 Kongzili', 'libur_nasional'),
  ('2027-03-08', 'Hari Suci Nyepi (Tahun Baru Saka 1949)', 'libur_nasional'),
  ('2027-03-09', 'Cuti Bersama Idulfitri 1448 H', 'cuti_bersama'),
  ('2027-03-10', 'Idulfitri 1448 H', 'libur_nasional'),
  ('2027-03-11', 'Idulfitri 1448 H', 'libur_nasional'),
  ('2027-03-12', 'Cuti Bersama Idulfitri 1448 H', 'cuti_bersama'),
  ('2027-03-15', 'Cuti Bersama Idulfitri 1448 H', 'cuti_bersama'),
  ('2027-03-25', 'Cuti Bersama Wafat Yesus Kristus', 'cuti_bersama'),
  ('2027-03-26', 'Wafat Yesus Kristus', 'libur_nasional'),
  ('2027-03-28', 'Kebangkitan Yesus Kristus (Paskah)', 'libur_nasional'),
  ('2027-05-01', 'Hari Buruh Internasional', 'libur_nasional'),
  ('2027-05-06', 'Kenaikan Yesus Kristus', 'libur_nasional'),
  ('2027-05-17', 'Iduladha 1448 H', 'libur_nasional'),
  ('2027-05-18', 'Cuti Bersama Iduladha 1448 H', 'cuti_bersama'),
  ('2027-05-19', 'Cuti Bersama Hari Raya Waisak 2571 BE', 'cuti_bersama'),
  ('2027-05-20', 'Hari Raya Waisak 2571 BE', 'libur_nasional'),
  ('2027-06-01', 'Hari Lahir Pancasila', 'libur_nasional'),
  ('2027-06-06', 'Tahun Baru Islam 1449 H', 'libur_nasional'),
  ('2027-08-15', 'Maulid Nabi Muhammad SAW', 'libur_nasional'),
  ('2027-08-17', 'Proklamasi Kemerdekaan RI', 'libur_nasional'),
  ('2027-12-24', 'Cuti Bersama Kelahiran Yesus Kristus', 'cuti_bersama'),
  ('2027-12-25', 'Kelahiran Yesus Kristus', 'libur_nasional'),
  ('2027-12-26', 'Isra Mikraj Nabi Muhammad SAW 1449 H', 'libur_nasional')
on conflict (tanggal) do update set keterangan = excluded.keterangan, jenis = excluded.jenis;

-- Apakah cuti bersama dianggap hari libur saat menghitung hari kerja untuk target progres?
-- (Cuti bersama bersifat opsional bagi swasta.) Ubah menjadi false jika lapangan tetap bekerja.
insert into public.system_settings (key, value) values ('cuti_bersama_is_holiday', 'true'::jsonb)
on conflict (key) do nothing;
