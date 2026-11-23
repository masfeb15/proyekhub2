-- =====================================================================
-- 0005_functions_test.sql  —  uji otomatis langkah E
-- Jalankan di SQL Editor dengan role postgres (tab BARU).
-- Hasil yang benar: pesan galat yang diawali "LULUS" (data uji dibatalkan otomatis,
-- termasuk perubahan sementara pada kalender dan pengaturan di dalam uji ini).
-- Jika diawali "GAGAL", kirim pesannya ke saya.
-- =====================================================================
do $$
declare
  v_admin  uuid;
  v_p      bigint;
  v_ver    bigint;
  v_sec    bigint;
  v_key    uuid;
  v_note   bigint;
  v_upd    timestamptz;
  v_n      integer;
  v_n2     integer;
  v_num    numeric;
  v_s      text;
  v_rule   text;
  d0       date := date_trunc('week', current_date)::date - 21;   -- Senin, 3 minggu lalu
  arr      numeric[];
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  if v_admin is null then raise exception 'GAGAL: tidak ada admin aktif'; end if;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);

  -- Kondisi deterministik: tanpa kalender libur, Senin-Sabtu, cuti bersama tidak libur
  delete from public.work_calendar;
  update public.system_settings set value = 'false'::jsonb where key = 'cuti_bersama_is_holiday';
  update public.system_settings set value = '[1,2,3,4,5,6]'::jsonb where key = 'work_days';

  -- 1. Hari kerja: 4 minggu Senin-Sabtu = 24 hari
  select count(*) into v_n from public.fn_working_days(d0, d0 + 27);
  if v_n <> 24 then raise exception 'GAGAL: hari kerja % (seharusnya 24)', v_n; end if;

  -- 2. Target otomatis saat proyek dibuat: 10, 30, 60, 100
  insert into public.projects (kode, nama, tgl_mulai, target_selesai)
  values ('UJI-E1', 'Proyek Uji E', d0, d0 + 27) returning id into v_p;
  select array_agg(target_kumulatif order by tanggal_minggu) into arr from public.progress_targets where project_id = v_p;
  if arr is distinct from array[10, 30, 60, 100]::numeric[] then
    raise exception 'GAGAL: target otomatis = % (seharusnya 10,30,60,100)', arr;
  end if;

  -- 3. Edit manual tidak ditimpa; reset mengembalikan otomatis
  update public.progress_targets set target_kumulatif = 35, is_manual = true
   where project_id = v_p and tanggal_minggu = d0 + 7;
  perform public.fn_generate_targets(v_p);
  select target_kumulatif into v_num from public.progress_targets where project_id = v_p and tanggal_minggu = d0 + 7;
  if v_num <> 35 then raise exception 'GAGAL: target manual tertimpa (%)', v_num; end if;
  perform public.fn_generate_targets(v_p, true);
  select target_kumulatif into v_num from public.progress_targets where project_id = v_p and tanggal_minggu = d0 + 7;
  if v_num <> 30 then raise exception 'GAGAL: reset ke otomatis gagal (%)', v_num; end if;

  -- 4. Libur khusus mengurangi hari kerja: 23 hari -> minggu 1 = 5/23*4*10 = 8,6957
  insert into public.work_calendar (tanggal, keterangan, jenis) values (d0 + 1, 'uji', 'libur_khusus');
  perform public.fn_generate_targets(v_p, true);
  select target_kumulatif into v_num from public.progress_targets where project_id = v_p and tanggal_minggu = d0;
  if abs(v_num - 8.6957) > 0.001 then raise exception 'GAGAL: target dengan libur = % (seharusnya 8,6957)', v_num; end if;
  delete from public.work_calendar;
  perform public.fn_generate_targets(v_p, true);

  -- 5. Cuti bersama dihitung libur hanya jika pengaturan true
  insert into public.work_calendar (tanggal, keterangan, jenis) values (d0 + 1, 'uji', 'cuti_bersama');
  select count(*) into v_n from public.fn_working_days(d0, d0 + 27);
  update public.system_settings set value = 'true'::jsonb where key = 'cuti_bersama_is_holiday';
  select count(*) into v_n2 from public.fn_working_days(d0, d0 + 27);
  update public.system_settings set value = 'false'::jsonb where key = 'cuti_bersama_is_holiday';
  delete from public.work_calendar;
  if v_n <> 24 or v_n2 <> 23 then raise exception 'GAGAL: cuti bersama (false=%, true=%), seharusnya 24 dan 23', v_n, v_n2; end if;

  -- RAB aktif satu item (bobot 100%)
  insert into public.boq_versions (project_id, jenis) values (v_p, 'awal') returning id into v_ver;
  insert into public.boq_sections (version_id, nomor, nama) values (v_ver, 'I', 'UJI') returning id into v_sec;
  insert into public.boq_items (version_id, section_id, kode, uraian, volume, harga_satuan) values (v_ver, v_sec, 'I.1', 'Item', 1, 1000);
  perform public.fn_activate_boq_version(v_ver);
  select item_key into v_key from public.boq_items where version_id = v_ver;

  -- 6. Laporan minggu 1: 5% vs target 10 -> deviasi -5 -> warning; status jadi in_progress
  perform public.fn_submit_progress_report(v_p, d0, jsonb_build_array(jsonb_build_object('item_key', v_key, 'percent', 5)));
  select lifecycle_status::text into v_s from public.projects where id = v_p;
  if v_s <> 'in_progress' then raise exception 'GAGAL: status proyek % (seharusnya in_progress)', v_s; end if;
  select a.level::text into v_s from public.alerts a join public.alert_rules r on r.id = a.rule_id
   where a.project_id = v_p and r.kode = 'DEVIASI_NEGATIF' and a.diselesaikan_pada is null;
  if v_s is distinct from 'warning' then raise exception 'GAGAL: alert deviasi minggu 1 = % (seharusnya warning)', v_s; end if;

  -- 7. Minggu 2: 10% vs target 30 -> critical; tidak ada alert ganda; kesehatan critical
  perform public.fn_submit_progress_report(v_p, d0 + 7, jsonb_build_array(jsonb_build_object('item_key', v_key, 'percent', 10)));
  select count(*), min(a.level::text) into v_n, v_s from public.alerts a join public.alert_rules r on r.id = a.rule_id
   where a.project_id = v_p and r.kode = 'DEVIASI_NEGATIF' and a.diselesaikan_pada is null;
  if v_n <> 1 or v_s <> 'critical' then raise exception 'GAGAL: alert deviasi minggu 2 (n=%, level=%)', v_n, v_s; end if;
  select health_status::text into v_s from public.v_project_health where project_id = v_p;
  if v_s <> 'critical' then raise exception 'GAGAL: kesehatan % (seharusnya critical)', v_s; end if;

  -- 8. Minggu 3: 95% vs target 60 -> alert deviasi dan deadline tertutup -> on_track
  perform public.fn_submit_progress_report(v_p, d0 + 14, jsonb_build_array(jsonb_build_object('item_key', v_key, 'percent', 95)));
  select count(*) into v_n from public.alerts where project_id = v_p and diselesaikan_pada is null;
  select health_status::text into v_s from public.v_project_health where project_id = v_p;
  if v_n <> 0 or v_s <> 'on_track' then raise exception 'GAGAL: setelah pulih masih ada % alert aktif, kesehatan %', v_n, v_s; end if;

  -- 9. Kendala prioritas tinggi memicu alert langsung, selesai menutupnya
  insert into public.field_notes (project_id, jenis, judul, prioritas) values (v_p, 'kendala', 'Material tertahan', 'tinggi') returning id into v_note;
  select health_status::text into v_s from public.v_project_health where project_id = v_p;
  if v_s <> 'critical' then raise exception 'GAGAL: kendala tinggi tidak memicu critical (%)', v_s; end if;
  update public.field_notes set status = 'selesai' where id = v_note;
  select health_status::text into v_s from public.v_project_health where project_id = v_p;
  if v_s <> 'on_track' then raise exception 'GAGAL: kendala selesai tidak menutup alert (%)', v_s; end if;

  -- 10. Aktivitas terlambat: 1 -> warning, 3 -> critical, dihapus -> tertutup
  insert into public.activities (project_id, nama, rencana_mulai, rencana_selesai) values (v_p, 'T1', d0, d0 + 3);
  select health_status::text into v_s from public.v_project_health where project_id = v_p;
  if v_s <> 'warning' then raise exception 'GAGAL: 1 aktivitas terlambat -> % (seharusnya warning)', v_s; end if;
  insert into public.activities (project_id, nama, rencana_mulai, rencana_selesai) values (v_p, 'T2', d0, d0 + 3), (v_p, 'T3', d0, d0 + 3);
  select health_status::text into v_s from public.v_project_health where project_id = v_p;
  if v_s <> 'critical' then raise exception 'GAGAL: 3 aktivitas terlambat -> % (seharusnya critical)', v_s; end if;
  delete from public.activities where project_id = v_p;
  select health_status::text into v_s from public.v_project_health where project_id = v_p;
  if v_s <> 'on_track' then raise exception 'GAGAL: alert aktivitas tidak tertutup (%)', v_s; end if;

  -- 11. Progres stagnan (ambang diubah jadi 1 laporan): minggu ini 95% tetap -> critical, naik -> tertutup
  update public.alert_rules set parameter = '{"minggu":1}'::jsonb where kode = 'PROGRES_STAGNAN';
  perform public.fn_submit_progress_report(v_p, d0 + 21, '[]'::jsonb);
  select count(*) into v_n from public.alerts a join public.alert_rules r on r.id = a.rule_id
   where a.project_id = v_p and r.kode = 'PROGRES_STAGNAN' and a.diselesaikan_pada is null;
  if v_n <> 1 then raise exception 'GAGAL: alert stagnan tidak muncul (n=%)', v_n; end if;
  select updated_at into v_upd from public.progress_reports where project_id = v_p and tanggal_minggu = d0 + 21;
  perform public.fn_submit_progress_report(v_p, d0 + 21, jsonb_build_array(jsonb_build_object('item_key', v_key, 'percent', 96)), null, v_upd);
  select count(*) into v_n from public.alerts a join public.alert_rules r on r.id = a.rule_id
   where a.project_id = v_p and r.kode = 'PROGRES_STAGNAN' and a.diselesaikan_pada is null;
  if v_n <> 0 then raise exception 'GAGAL: alert stagnan tidak tertutup setelah progres naik'; end if;

  -- 12. Melewati target selesai: target dimajukan ke kemarin, progres 96% -> critical
  update public.projects set target_selesai = current_date - 1 where id = v_p;
  select count(*) into v_n from public.alerts a join public.alert_rules r on r.id = a.rule_id
   where a.project_id = v_p and r.kode = 'LEWAT_TARGET_SELESAI' and a.diselesaikan_pada is null and a.level = 'critical';
  if v_n <> 1 then raise exception 'GAGAL: alert lewat target tidak muncul (n=%)', v_n; end if;

  -- 13. Evaluasi berulang tidak membuat alert ganda
  select count(*) into v_n from public.alerts where diselesaikan_pada is null;
  perform public.fn_evaluate_alerts(); perform public.fn_evaluate_alerts(v_p);
  select count(*) into v_n2 from public.alerts where diselesaikan_pada is null;
  if v_n <> v_n2 then raise exception 'GAGAL: evaluasi berulang mengubah jumlah alert (% -> %)', v_n, v_n2; end if;

  -- 14. Proyek selesai: semua alert tertutup, kesehatan kosong
  update public.projects set lifecycle_status = 'completed' where id = v_p;
  select count(*) into v_n from public.alerts where project_id = v_p and diselesaikan_pada is null;
  select health_status::text into v_s from public.v_project_health where project_id = v_p;
  if v_n <> 0 or v_s is not null then raise exception 'GAGAL: proyek completed masih punya alert (%) atau health (%)', v_n, v_s; end if;

  raise exception 'LULUS: semua pemeriksaan langkah E berhasil (data uji dibatalkan otomatis)';
end $$;
