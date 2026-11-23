-- =====================================================================
-- 0007_project_data_test.sql  —  uji otomatis Tonggak 2A
-- Jalankan di SQL Editor dengan role postgres (tab BARU). Hasil yang benar: galat berawalan "LULUS"
-- (semua data uji dibatalkan otomatis). Jika berawalan "GAGAL", kirim pesannya ke saya.
-- =====================================================================
do $$
declare
  v_seq_last bigint; v_seq_called boolean;
  v_admin uuid; r jsonb; v_n integer; v_s text; v_id bigint; v_kode_tbd text;
  rows jsonb := jsonb_build_array(
    jsonb_build_object('import_key','UJI:1','kode','UJI-7-A','nama','RS Uji Satu','kode_spi','SPI-1','tahun_kontrak',2026,'wilayah','BARAT','area','JATENG 1','jenis','IGM','kategori_usaha','PROYEK','status_legacy','PROGRESS','progres_legacy',40,'nilai_kontrak',1000000,'pic_teknik','Budi Uji','tgl_bast','2025-01-31'),
    jsonb_build_object('import_key','UJI:2','kode','UJI-7-B','nama','RS Uji Dua','wilayah','TIMUR','area','JATENG 1','jenis','PTS','status_legacy','RETENSI','nilai_kontrak',2000000),
    jsonb_build_object('import_key','UJI:3','kode','UJI-7-C','nama','RS Uji Tiga','status_legacy','FINISH RETENSI','nilai_kontrak',3000000),
    jsonb_build_object('import_key','UJI:4','kode','UJI-7-D','nama','RS Uji Empat','status_legacy','BATAL','nilai_kontrak',4000000),
    jsonb_build_object('import_key','UJI:5','kode',null,'nama','RS Tanpa Kode','status_legacy','FINISH','nilai_kontrak',5000000,'tgl_mulai','2026-10-05','target_selesai','2026-12-30'),
    jsonb_build_object('import_key','UJI:6','kode','UJI-7-A','nama','RS Kode Ganda','status_legacy','FINISH','nilai_kontrak',6000000)   -- kode sama dengan baris 1
  );
begin
  -- Urutan kode sementara tidak ikut dibatalkan oleh rollback; simpan nilainya agar dipulihkan di akhir.
  select last_value, is_called into v_seq_last, v_seq_called from public.seq_kode_sementara;
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  if v_admin is null then raise exception 'GAGAL: tidak ada admin aktif'; end if;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);

  -- 1. Impor: 5 masuk, 1 galat (kode ganda ditangkap per baris, tidak menggagalkan yang lain)
  r := public.fn_import_projects(rows, false);
  if (r->>'dimasukkan')::int <> 5 or jsonb_array_length(r->'galat') <> 1 then raise exception 'GAGAL: hasil impor %', r; end if;

  -- 2. Pemetaan status dan retensi
  select string_agg(kode || '=' || lifecycle_status || '/' || coalesce(retensi_status,'-'), ',' order by kode) into v_s
    from public.projects where import_key like 'UJI:%' and kode like 'UJI-7-%';
  if v_s <> 'UJI-7-A=in_progress/-,UJI-7-B=completed/berjalan,UJI-7-C=completed/selesai,UJI-7-D=cancelled/-' then
    raise exception 'GAGAL: pemetaan status = %', v_s;
  end if;

  -- 3. Master dibuat otomatis, area terkait wilayah yang benar, nama sama di wilayah berbeda = area berbeda
  select count(*) into v_n from public.areas a join public.regions g on g.id = a.region_id where a.nama = 'JATENG 1' and g.nama in ('BARAT','TIMUR');
  if v_n <> 2 then raise exception 'GAGAL: area JATENG 1 harus ada di dua wilayah (%)', v_n; end if;
  if not exists (select 1 from public.project_managers where nama = 'Budi Uji') or not exists (select 1 from public.project_types where nama = 'IGM') then
    raise exception 'GAGAL: master PM/jenis tidak dibuat';
  end if;

  -- 4. Kode kosong -> TBD-xxxx dan ditandai sementara
  select kode into v_kode_tbd from public.projects where import_key = 'UJI:5';
  if v_kode_tbd !~ '^TBD-[0-9]{4}$' or not (select kode_sementara from public.projects where import_key = 'UJI:5') then
    raise exception 'GAGAL: kode sementara = %', v_kode_tbd;
  end if;

  -- 5. Proyek tanpa tanggal diperbolehkan; tanggal mulai + target selesai dibaca
  select count(*) into v_n from public.projects where import_key in ('UJI:1','UJI:2','UJI:3','UJI:4') and tgl_mulai is null and target_selesai is null;
  if v_n <> 4 then raise exception 'GAGAL: tanggal kosong tidak diterima (%)', v_n; end if;

  -- 6. Impor ulang tidak menggandakan; mode perbarui memperbarui
  r := public.fn_import_projects(rows, false);
  if (r->>'dimasukkan')::int <> 0 or (r->>'dilewati')::int <> 5 then raise exception 'GAGAL: impor ulang %', r; end if;
  r := public.fn_import_projects(jsonb_build_array(jsonb_build_object('import_key','UJI:1','kode','UJI-7-A','nama','RS Uji Satu (baru)','status_legacy','PROGRESS','nilai_kontrak',1500000)), true);
  if (r->>'diperbarui')::int <> 1 then raise exception 'GAGAL: perbarui %', r; end if;
  if (select nama || '|' || nilai_kontrak::text from public.projects where import_key = 'UJI:1') <> 'RS Uji Satu (baru)|1500000.00' then raise exception 'GAGAL: nilai tidak diperbarui'; end if;

  -- 7. Finalisasi membuat target hanya untuk proyek aktif yang bertanggal lengkap (UJI:5 sudah FINISH -> tidak)
  update public.projects set tgl_mulai = '2026-10-05', target_selesai = '2026-12-30' where import_key = 'UJI:1';
  r := public.fn_finalize_import();
  select count(*) into v_n from public.progress_targets t join public.projects p on p.id = t.project_id where p.import_key = 'UJI:1';
  if v_n < 10 then raise exception 'GAGAL: target proyek aktif tidak dibuat (%) %', v_n, r; end if;
  select count(*) into v_n from public.progress_targets t join public.projects p on p.id = t.project_id where p.import_key = 'UJI:5';
  if v_n <> 0 then raise exception 'GAGAL: target dibuat untuk proyek selesai'; end if;

  -- 8. Log progres: cocok dengan kode, idempoten, baris tanpa proyek dihitung
  r := public.fn_import_progress_logs(jsonb_build_array(
        jsonb_build_object('import_key','LUJI:1','kode','UJI-7-A','tanggal','2025-03-01','pct_sebelum',0,'pct_baru',30,'tagihan',1000,'no_invoice','INV-1','keterangan','TERMIN I'),
        jsonb_build_object('import_key','LUJI:2','kode','TIDAK-ADA','pct_baru',10)));
  if (r->>'dimasukkan')::int <> 1 or (r->>'tanpa_proyek')::int <> 1 then raise exception 'GAGAL: impor log %', r; end if;
  r := public.fn_import_progress_logs(jsonb_build_array(jsonb_build_object('import_key','LUJI:1','kode','UJI-7-A','pct_baru',30)));
  if (r->>'dilewati')::int <> 1 then raise exception 'GAGAL: impor ulang log %', r; end if;

  -- 9. View daftar proyek: nama master, perlu dilengkapi, hanya proyek aktif tanpa tanggal
  select id into v_id from public.projects where import_key = 'UJI:2';
  update public.projects set lifecycle_status = 'in_progress' where id = v_id;
  select count(*) into v_n from public.v_projects_list where id = v_id and perlu_dilengkapi and wilayah = 'TIMUR' and area = 'JATENG 1' and jenis = 'PTS';
  if v_n <> 1 then raise exception 'GAGAL: v_projects_list (perlu_dilengkapi/nama master)'; end if;
  select count(*) into v_n from information_schema.columns where table_schema = 'public' and table_name = 'v_projects_list' and column_name in ('import_key', 'nilai_hpp', 'tertagih');
  if v_n <> 0 then raise exception 'GAGAL: kolom internal/keuangan bocor ke v_projects_list'; end if;

  perform setval('public.seq_kode_sementara', v_seq_last, v_seq_called);
  raise exception 'LULUS: semua pemeriksaan Tonggak 2A berhasil (data uji dibatalkan otomatis)';
end $$;
