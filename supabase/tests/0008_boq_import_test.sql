-- =====================================================================
-- 0008_boq_import_test.sql  —  uji otomatis Tonggak 2B (RAB)
-- Jalankan di SQL Editor dengan role postgres (tab BARU). Hasil yang benar: galat berawalan "LULUS"
-- (semua data uji dibatalkan otomatis). Jika berawalan "GAGAL", kirim pesannya ke saya.
-- =====================================================================
do $$
declare
  v_admin uuid; v_p bigint; r jsonb; v_ver1 bigint; v_ver2 bigint; v_n integer; v_x numeric; v_key_a uuid; v_key_a2 uuid; v_rep bigint;
  v_ok boolean;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  if v_admin is null then raise exception 'GAGAL: tidak ada admin aktif'; end if;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);

  insert into public.projects (kode, nama, tgl_mulai, target_selesai, nilai_kontrak, lifecycle_status, progres_legacy)
  values ('UJI-8-1', 'Proyek Uji RAB 2B', current_date - 14, current_date + 60, 300000, 'in_progress', 40) returning id into v_p;

  -- 1. Impor pertama membuat draf awal otomatis; total mengikuti dokumen (bukan volume x harga)
  r := public.fn_import_boq(v_p, jsonb_build_object(
    'sections', jsonb_build_array(
      jsonb_build_object('nomor','I','nama','PEKERJAAN PERSIAPAN','urutan',1,'kategori','other'),
      jsonb_build_object('nomor','II','nama','INSTALASI GAS','urutan',2,'kategori','medical_gas')),
    'items', jsonb_build_array(
      jsonb_build_object('section_nomor','I','kode','I.1','uraian','Mobilisasi','satuan','Ls','volume',1,'harga_satuan',50000,'nilai',50000,'urutan',1),
      jsonb_build_object('section_nomor','II','kode','II.1','uraian','Wall Panel','satuan','m2','volume',79.5,'harga_satuan',734300,'nilai',58374647,'urutan',2),   -- 79,5 x 734.300 = 58.376.850 != tertulis
      jsonb_build_object('section_nomor','II','kode','II.2','uraian','Pipa 3/8','satuan','m','volume',10,'harga_satuan',20000,'nilai',200000,'urutan',3))),
    'RAB-uji.xlsx', 58624647);
  v_ver1 := (r->>'version_id')::bigint;
  if r->>'jenis' <> 'awal' or (r->>'item')::int <> 3 or (r->>'bagian')::int <> 2 then raise exception 'GAGAL: hasil impor awal %', r; end if;
  if (r->>'total')::numeric <> 58624647 then raise exception 'GAGAL: total harus sama dengan dokumen (58.624.647), dapat %', r->>'total'; end if;
  select nilai into v_x from public.boq_items where version_id = v_ver1 and kode = 'II.1';
  if v_x <> 58374647 then raise exception 'GAGAL: nilai item tidak dipertahankan (%)', v_x; end if;
  select count(*) into v_n from public.v_boq_version_totals where version_id = v_ver1 and selisih_vs_dokumen = 0 and sumber_berkas = 'RAB-uji.xlsx' and total_dokumen = 58624647;
  if v_n <> 1 then raise exception 'GAGAL: v_boq_version_totals tidak memuat info berkas'; end if;
  select round(sum(bobot), 6) into v_x from public.v_boq_item_weights where version_id = v_ver1;
  if v_x <> 100 then raise exception 'GAGAL: jumlah bobot % (harus 100)', v_x; end if;

  -- 2. Perilaku nilai pada penyuntingan manual
  update public.boq_items set volume = 20 where version_id = v_ver1 and kode = 'II.2';                       -- nilai ikut dihitung ulang
  select nilai into v_x from public.boq_items where version_id = v_ver1 and kode = 'II.2';
  if v_x <> 400000 then raise exception 'GAGAL: nilai tidak dihitung ulang saat volume berubah (%)', v_x; end if;
  update public.boq_items set nilai = 123 where version_id = v_ver1 and kode = 'II.2';                        -- nilai eksplisit dipertahankan
  select nilai into v_x from public.boq_items where version_id = v_ver1 and kode = 'II.2';
  if v_x <> 123 then raise exception 'GAGAL: nilai eksplisit tertimpa (%)', v_x; end if;
  update public.boq_items set nilai = 200000, volume = 10 where version_id = v_ver1 and kode = 'II.2';
  insert into public.boq_items (version_id, section_id, kode, uraian, volume, harga_satuan)
    select v_ver1, id, 'II.9', 'Tambahan manual', 3, 1000 from public.boq_sections where version_id = v_ver1 and nomor = 'II';
  select nilai into v_x from public.boq_items where version_id = v_ver1 and kode = 'II.9';
  if v_x <> 3000 then raise exception 'GAGAL: nilai default = volume x harga (%)', v_x; end if;
  delete from public.boq_items where version_id = v_ver1 and kode = 'II.9';

  -- 3. Impor mengganti isi draf (bukan menambah)
  r := public.fn_import_boq(v_p, jsonb_build_object(
    'sections', jsonb_build_array(jsonb_build_object('nomor','A','nama','SEMUA','urutan',1)),
    'items', jsonb_build_array(
      jsonb_build_object('section_nomor','A','kode','A.1','uraian','Mobilisasi','satuan','Ls','volume',1,'harga_satuan',50000,'nilai',50000),
      jsonb_build_object('section_nomor','A','kode','A.2','uraian','Wall Panel','satuan','m2','volume',79.5,'harga_satuan',734300,'nilai',58374647),
      jsonb_build_object('section_nomor','A','kode','A.3','uraian','Pipa 3/8','satuan','m','volume',10,'harga_satuan',20000,'nilai',200000))));
  select count(*) into v_n from public.boq_items where version_id = v_ver1;
  if v_n <> 3 or (r->>'version_id')::bigint <> v_ver1 then raise exception 'GAGAL: impor ulang ke draf seharusnya mengganti isi (% item)', v_n; end if;

  -- 4. Aktivasi, lalu laporan awal dari progres sistem lama (40%)
  perform public.fn_activate_boq_version(v_ver1);
  v_ok := false;
  begin perform public.fn_import_boq(v_p, '{"sections":[],"items":[{}]}'::jsonb); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: impor ke proyek tanpa draf (RAB aktif) seharusnya ditolak'; end if;
  v_rep := public.fn_create_baseline_report(v_p);
  select reported_progress into v_x from public.progress_reports where id = v_rep;
  if round(v_x, 2) <> 40 then raise exception 'GAGAL: laporan awal = % (seharusnya 40)', v_x; end if;
  select count(*) into v_n from public.progress_items where report_id = v_rep and percent_complete = 40;
  if v_n <> 3 then raise exception 'GAGAL: semua item harus 40%% (% item)', v_n; end if;
  v_ok := false;
  begin perform public.fn_create_baseline_report(v_p); exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: laporan awal kedua seharusnya ditolak'; end if;

  -- 5. Addendum: impor revisi lengkap; item dengan uraian sama mempertahankan item_key, histori tetap tersambung
  select item_key into v_key_a from public.boq_items where version_id = v_ver1 and uraian = 'Wall Panel';
  v_ver2 := public.fn_create_addendum(v_p, 'tambah', 'Revisi', current_date);
  r := public.fn_import_boq(v_p, jsonb_build_object(
    'sections', jsonb_build_array(jsonb_build_object('nomor','A','nama','SEMUA','urutan',1)),
    'items', jsonb_build_array(
      jsonb_build_object('section_nomor','A','kode','A.1','uraian','Wall Panel','satuan','m2','volume',79.5,'harga_satuan',734300,'nilai',58374647),        -- tetap
      jsonb_build_object('section_nomor','A','kode','A.2','uraian','Pintu Hermetik','satuan','unit','volume',1,'harga_satuan',1000000,'nilai',1000000))),     -- baru; Mobilisasi & Pipa hilang
    'RAB-revisi.xlsx', 59374647);
  if (r->>'dipertahankan')::int <> 1 or (r->>'baru')::int <> 1 or (r->>'hilang')::int <> 2 then raise exception 'GAGAL: diff addendum %', r; end if;
  select item_key into v_key_a2 from public.boq_items where version_id = v_ver2 and uraian = 'Wall Panel';
  if v_key_a2 <> v_key_a then raise exception 'GAGAL: item_key tidak dipertahankan'; end if;
  perform public.fn_activate_boq_version(v_ver2);
  -- progres lama dihitung ulang dengan bobot baru: Wall Panel 58.374.647 / 59.374.647 x 40% (Pintu 0%)
  select aktual_kumulatif into v_x from public.v_project_progress where report_id = v_rep;
  if abs(v_x - (58374647.0 / 59374647.0 * 40)) > 0.001 then raise exception 'GAGAL: progres dihitung ulang = %', v_x; end if;
  select reported_progress into v_x from public.progress_reports where id = v_rep;
  if round(v_x, 2) <> 40 then raise exception 'GAGAL: snapshot reported_progress berubah (%)', v_x; end if;

  raise exception 'LULUS: semua pemeriksaan Tonggak 2B (database) berhasil (data uji dibatalkan otomatis)';
end $$;
