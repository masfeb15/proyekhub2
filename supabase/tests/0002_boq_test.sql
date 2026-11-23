-- =====================================================================
-- 0002_boq_test.sql  —  uji otomatis langkah B
-- Jalankan di SQL Editor dengan role postgres (tab BARU, jangan di tab migrasi).
-- Skrip ini membuat data uji, memeriksa aturan RAB, lalu SENGAJA menutup dengan
-- galat berisi kata "LULUS" agar seluruh data uji dibatalkan (rollback).
--   * Hasil "ERROR: ... LULUS ..."  = semua pemeriksaan berhasil, tidak ada data tersisa.
--   * Hasil "ERROR: ... GAGAL ..."  = ada pemeriksaan yang gagal; kirim pesannya ke saya.
-- =====================================================================
do $$
declare
  v_admin    uuid;
  v_project  bigint;
  v_ver1     bigint;
  v_sec      bigint;
  v_ver2     bigint;
  v_n        integer;
  v_bobot1   numeric;
  v_bobot2   numeric;
  v_status   public.boq_version_status;
  v_ok       boolean;
begin
  -- Jalankan sebagai admin pertama (supaya pemeriksaan role di fungsi lulus)
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  if v_admin is null then raise exception 'GAGAL: tidak ada admin aktif di profiles'; end if;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);

  -- 1. Proyek uji dan RAB awal (draft)
  insert into public.projects (kode, nama, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI-B1', 'Proyek Uji RAB', '2026-11-01', '2026-12-31', 5000)
  returning id into v_project;

  insert into public.boq_versions (project_id, jenis) values (v_project, 'awal') returning id into v_ver1;
  select status into v_status from public.boq_versions where id = v_ver1;
  if v_status <> 'draft' then raise exception 'GAGAL: versi baru bukan draft'; end if;

  insert into public.boq_sections (version_id, nomor, nama, kategori)
  values (v_ver1, 'I', 'PEKERJAAN INSTALASI', 'medical_gas') returning id into v_sec;
  insert into public.boq_items (version_id, section_id, kode, uraian, satuan, volume, harga_satuan)
  values (v_ver1, v_sec, 'I.1', 'Pipa copper 5/8"', 'mtr', 2, 1000),
         (v_ver1, v_sec, 'I.2', 'Manifold system', 'Set', 1, 3000);

  -- 2. Nilai dan bobot: total 5000 -> 40% dan 60%
  select bobot into v_bobot1 from public.v_boq_item_weights where version_id = v_ver1 and kode = 'I.1';
  select bobot into v_bobot2 from public.v_boq_item_weights where version_id = v_ver1 and kode = 'I.2';
  if round(v_bobot1, 4) <> 40 or round(v_bobot2, 4) <> 60 then
    raise exception 'GAGAL: bobot salah (% dan %), seharusnya 40 dan 60', v_bobot1, v_bobot2;
  end if;
  select total_nilai into v_bobot1 from public.v_boq_version_totals where version_id = v_ver1;
  if v_bobot1 <> 5000 then raise exception 'GAGAL: total nilai % seharusnya 5000', v_bobot1; end if;

  -- 3. Aktivasi
  perform public.fn_activate_boq_version(v_ver1);
  select status into v_status from public.boq_versions where id = v_ver1;
  if v_status <> 'aktif' then raise exception 'GAGAL: versi 1 tidak aktif setelah aktivasi'; end if;

  -- 4. RAB aktif harus terkunci
  v_ok := false;
  begin
    update public.boq_items set volume = 99 where version_id = v_ver1 and kode = 'I.1';
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: item pada RAB aktif masih bisa diubah'; end if;

  -- 5. Status tidak boleh diubah langsung
  v_ok := false;
  begin
    update public.boq_versions set status = 'arsip' where id = v_ver1;
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: status versi bisa diubah tanpa fungsi aktivasi'; end if;

  -- 6. Tidak boleh membuat RAB awal kedua
  v_ok := false;
  begin
    insert into public.boq_versions (project_id, jenis) values (v_project, 'awal');
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: RAB awal kedua diizinkan'; end if;

  -- 7. Addendum: salin, ubah, aktifkan
  v_ver2 := public.fn_create_addendum(v_project, 'tambah', 'Penambahan titik gas', current_date);
  select count(*) into v_n from public.boq_items where version_id = v_ver2;
  if v_n <> 2 then raise exception 'GAGAL: addendum menyalin % item, seharusnya 2', v_n; end if;

  select id into v_sec from public.boq_sections where version_id = v_ver2 and nomor = 'I';
  insert into public.boq_items (version_id, section_id, kode, uraian, satuan, volume, harga_satuan)
  values (v_ver2, v_sec, 'I.3', 'Alarm gas', 'Bh', 1, 5000);   -- total menjadi 10000

  perform public.fn_activate_boq_version(v_ver2);

  select count(*) into v_n from public.boq_versions where project_id = v_project and status = 'aktif';
  if v_n <> 1 then raise exception 'GAGAL: jumlah versi aktif % seharusnya 1', v_n; end if;
  select status into v_status from public.boq_versions where id = v_ver1;
  if v_status <> 'arsip' then raise exception 'GAGAL: versi 1 seharusnya diarsipkan'; end if;

  -- 8. Bobot dihitung ulang pada versi aktif (1000x2=2000 -> 20%)
  select bobot into v_bobot1 from public.v_boq_item_weights where version_id = v_ver2 and kode = 'I.1';
  if round(v_bobot1, 4) <> 20 then raise exception 'GAGAL: bobot addendum % seharusnya 20', v_bobot1; end if;

  -- 9. Item harus satu versi dengan bagiannya (FK gabungan)
  v_ok := false;
  begin
    insert into public.boq_items (version_id, section_id, kode, uraian, volume, harga_satuan)
    values (v_ver1, v_sec, 'X.1', 'salah versi', 1, 1);
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: item dengan versi berbeda dari bagiannya diterima'; end if;

  raise exception 'LULUS: semua pemeriksaan langkah B berhasil (data uji dibatalkan otomatis)';
end $$;
