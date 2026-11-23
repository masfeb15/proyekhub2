-- =====================================================================
-- 0003_progress_test.sql  —  uji otomatis langkah C
-- Jalankan di SQL Editor dengan role postgres (tab BARU).
-- Hasil yang benar: pesan galat yang diawali "LULUS" (data uji dibatalkan otomatis).
-- Jika diawali "GAGAL", kirim pesannya ke saya.
-- =====================================================================
do $$
declare
  v_admin   uuid;
  v_project bigint;
  v_v1      bigint;
  v_v2      bigint;
  v_sec     bigint;
  v_ka uuid; v_kb uuid; v_kc uuid;
  v_r1 bigint; v_r2 bigint; v_r3 bigint;
  v_upd     timestamptz;
  v_num     numeric;
  v_n       integer;
  v_ok      boolean;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  if v_admin is null then raise exception 'GAGAL: tidak ada admin aktif'; end if;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);

  -- Data dasar: proyek, RAB awal (A=2000 -> 40%, B=3000 -> 60%), aktif
  insert into public.projects (kode, nama, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI-C1', 'Proyek Uji Progres', '2026-10-01', '2026-12-31', 5000) returning id into v_project;
  insert into public.boq_versions (project_id, jenis) values (v_project, 'awal') returning id into v_v1;
  insert into public.boq_sections (version_id, nomor, nama, kategori) values (v_v1, 'I', 'GAS MEDIS', 'medical_gas') returning id into v_sec;
  insert into public.boq_items (version_id, section_id, kode, uraian, kategori, volume, harga_satuan)
  values (v_v1, v_sec, 'I.1', 'Item A', 'medical_gas', 2, 1000),
         (v_v1, v_sec, 'I.2', 'Item B', 'medical_gas', 1, 3000);
  perform public.fn_activate_boq_version(v_v1);
  select item_key into v_ka from public.boq_items where version_id = v_v1 and kode = 'I.1';
  select item_key into v_kb from public.boq_items where version_id = v_v1 and kode = 'I.2';

  -- 1. Minggu 1: A=50, B=10 -> 0,4*50 + 0,6*10 = 26
  v_r1 := public.fn_submit_progress_report(v_project, date '2026-11-02',
            jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 50),
                              jsonb_build_object('item_key', v_kb, 'percent', 10)), 'minggu 1');
  select reported_progress into v_num from public.progress_reports where id = v_r1;
  if round(v_num, 2) <> 26 then raise exception 'GAGAL: reported_progress minggu 1 = % (seharusnya 26)', v_num; end if;

  -- 2. Minggu 2: hanya A=60, B diwarisi 10 -> 24 + 6 = 30
  v_r2 := public.fn_submit_progress_report(v_project, date '2026-11-09',
            jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 60)));
  select count(*) into v_n from public.progress_items where report_id = v_r2;
  select percent_complete into v_num from public.progress_items where report_id = v_r2 and item_key = v_kb;
  if v_n <> 2 or v_num <> 10 then raise exception 'GAGAL: pewarisan item minggu 2 salah (n=%, B=%)', v_n, v_num; end if;
  select aktual_kumulatif into v_num from public.v_project_progress where report_id = v_r2;
  if round(v_num, 2) <> 30 then raise exception 'GAGAL: aktual minggu 2 = % (seharusnya 30)', v_num; end if;

  -- 3. Validasi: kirim ulang minggu 2 tanpa expected_updated_at -> KONFLIK
  v_ok := false;
  begin
    perform public.fn_submit_progress_report(v_project, date '2026-11-09',
              jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 65)));
  exception when sqlstate 'PC409' then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: konflik tidak terdeteksi'; end if;

  select updated_at into v_upd from public.progress_reports where id = v_r2;

  -- 4. Persen turun tanpa catatan ditolak
  v_ok := false;
  begin
    perform public.fn_submit_progress_report(v_project, date '2026-11-09',
              jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 40)), null, v_upd);
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: penurunan persen tanpa catatan diterima'; end if;

  -- 5. Persen turun dengan catatan diterima: A=40 -> 16 + 6 = 22
  perform public.fn_submit_progress_report(v_project, date '2026-11-09',
            jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 40, 'catatan', 'koreksi hasil opname')),
            null, v_upd);
  select aktual_kumulatif into v_num from public.v_project_progress where report_id = v_r2;
  if round(v_num, 2) <> 22 then raise exception 'GAGAL: aktual setelah koreksi = % (seharusnya 22)', v_num; end if;

  -- 6. Persen di luar 0-100, item asing, tanggal bukan Senin: semuanya ditolak
  v_ok := false;
  begin perform public.fn_submit_progress_report(v_project, date '2026-11-16',
          jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 120)));
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: persen 120 diterima'; end if;

  v_ok := false;
  begin perform public.fn_submit_progress_report(v_project, date '2026-11-16',
          jsonb_build_array(jsonb_build_object('item_key', gen_random_uuid(), 'percent', 10)));
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: item asing diterima'; end if;

  v_ok := false;
  begin perform public.fn_submit_progress_report(v_project, date '2026-11-17', '[]'::jsonb);
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: tanggal selain Senin diterima'; end if;

  -- 7. Target dan deviasi minggu 1: target 20 -> deviasi 26 - 20 = 6
  -- (sejak langkah E target dibuat otomatis saat proyek dibuat; di sini ditimpa manual jadi 20)
  insert into public.progress_targets (project_id, tanggal_minggu, target_kumulatif, is_manual)
  values (v_project, date '2026-11-02', 20, true)
  on conflict (project_id, tanggal_minggu) do update set target_kumulatif = 20, is_manual = true;
  select deviasi into v_num from public.v_project_deviation where report_id = v_r1;
  if round(v_num, 2) <> 6 then raise exception 'GAGAL: deviasi minggu 1 = % (seharusnya 6)', v_num; end if;
  select kenaikan_mingguan into v_num from public.v_project_deviation where report_id = v_r2;
  if round(v_num, 2) <> -4 then raise exception 'GAGAL: kenaikan minggu 2 = % (seharusnya -4: 26 -> 22)', v_num; end if;

  -- 8. Addendum: item C (5000, electrical) -> total 10000; bobot A 20, B 30, C 50
  v_v2 := public.fn_create_addendum(v_project, 'tambah', 'Penambahan panel', current_date);
  select id into v_sec from public.boq_sections where version_id = v_v2 and nomor = 'I';
  insert into public.boq_items (version_id, section_id, kode, uraian, kategori, volume, harga_satuan)
  values (v_v2, v_sec, 'I.3', 'Item C', 'electrical', 1, 5000);
  perform public.fn_activate_boq_version(v_v2);
  select item_key into v_kc from public.boq_items where version_id = v_v2 and kode = 'I.3';

  -- item_key terjaga lintas versi
  select count(*) into v_n from public.boq_items where version_id = v_v2 and item_key in (v_ka, v_kb);
  if v_n <> 2 then raise exception 'GAGAL: item_key tidak terjaga pada addendum'; end if;

  -- Progres minggu 1 dihitung ulang: 0,2*50 + 0,3*10 + 0,5*0 = 13; nilai dilaporkan tetap 26
  select aktual_kumulatif into v_num from public.v_project_progress where report_id = v_r1;
  if round(v_num, 2) <> 13 then raise exception 'GAGAL: aktual minggu 1 setelah addendum = % (seharusnya 13)', v_num; end if;
  select reported_progress into v_num from public.progress_reports where id = v_r1;
  if round(v_num, 2) <> 26 then raise exception 'GAGAL: snapshot reported_progress berubah (%)', v_num; end if;

  -- 9. Minggu 3 setelah addendum: C=20, A dan B diwarisi (40, 10) -> 8 + 3 + 10 = 21
  v_r3 := public.fn_submit_progress_report(v_project, date '2026-11-16',
            jsonb_build_array(jsonb_build_object('item_key', v_kc, 'percent', 20)));
  select aktual_kumulatif into v_num from public.v_project_latest where project_id = v_project;
  if round(v_num, 2) <> 21 then raise exception 'GAGAL: aktual minggu 3 = % (seharusnya 21)', v_num; end if;

  -- 10. Progres per kategori minggu 3: medical_gas bobot 50, kontribusi 11 -> 22%; electrical bobot 50 -> 20%
  select progres_kategori into v_num from public.v_progress_by_category where report_id = v_r3 and kategori = 'medical_gas';
  if round(v_num, 2) <> 22 then raise exception 'GAGAL: progres medical_gas = % (seharusnya 22)', v_num; end if;
  select progres_kategori into v_num from public.v_progress_by_category where report_id = v_r3 and kategori = 'electrical';
  if round(v_num, 2) <> 20 then raise exception 'GAGAL: progres electrical = % (seharusnya 20)', v_num; end if;

  raise exception 'LULUS: semua pemeriksaan langkah C berhasil (data uji dibatalkan otomatis)';
end $$;
