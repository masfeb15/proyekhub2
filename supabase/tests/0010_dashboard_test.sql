-- =====================================================================
-- 0010_dashboard_test.sql  —  uji fungsi dashboard (Tonggak 4A)
-- Jalankan dengan role postgres (tab BARU). Hasil benar: galat berawalan "LULUS" (data uji dibatalkan).
-- Jika berawalan "GAGAL", kirim pesannya ke saya.
-- =====================================================================
do $$
declare
  v_admin uuid; r jsonb; v_a bigint; v_b bigint; v_pm1 bigint; v_pm2 bigint; v_ra bigint; v_rb bigint; v_type bigint;
  p1 bigint; p2 bigint; p3 bigint; v bigint; k uuid; sec bigint;
  d0 date := date_trunc('week', current_date)::date - 21;      -- Senin 3 minggu lalu; proyek 4 minggu (target 10/30/60/100)
  w  date := date_trunc('week', current_date)::date;           -- minggu berjalan => target 100
  n numeric; j jsonb; i integer;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);
  perform set_config('app.bulk_import', 'off', true);

  -- kalender kosong agar target deterministik (dikembalikan oleh rollback)
  delete from public.work_calendar;
  update public.system_settings set value = 'false'::jsonb where key = 'cuti_bersama_is_holiday';

  insert into public.regions (nama) values ('UJI-A') returning id into v_ra;
  insert into public.regions (nama) values ('UJI-B') returning id into v_rb;
  insert into public.project_managers (nama) values ('PM Uji 1') returning id into v_pm1;
  insert into public.project_managers (nama) values ('PM Uji 2') returning id into v_pm2;
  insert into public.project_types (nama) values ('JENIS-UJI') returning id into v_type;

  -- tiga proyek: nilai 100/300/600 juta; A: P1,P2 (PM1), B: P3 (PM2)
  insert into public.projects (kode, nama, region_id, pm_id, type_id, tahun_kontrak, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI10-1', 'P1', v_ra, v_pm1, v_type, 2026, 'in_progress', d0, d0 + 27, 100000000) returning id into p1;
  insert into public.projects (kode, nama, region_id, pm_id, type_id, tahun_kontrak, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI10-2', 'P2', v_ra, v_pm1, v_type, 2026, 'in_progress', d0, d0 + 27, 300000000) returning id into p2;
  insert into public.projects (kode, nama, region_id, pm_id, type_id, tahun_kontrak, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI10-3', 'P3', v_rb, v_pm2, v_type, 2025, 'in_progress', d0, d0 + 27, 600000000) returning id into p3;
  -- proyek selesai dan proyek tanpa laporan (untuk KPI)
  insert into public.projects (kode, nama, region_id, type_id, lifecycle_status, nilai_kontrak, tahun_kontrak) values ('UJI10-4', 'P4 selesai', v_ra, v_type, 'completed', 50000000, 2026);
  insert into public.projects (kode, nama, region_id, pm_id, type_id, tahun_kontrak, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak) values ('UJI10-5', 'P5 tanpa laporan', v_ra, v_pm1, v_type, 2026, 'in_progress', d0, d0 + 27, 200000000);

  -- RAB satu item (bobot 100%) dan laporan minggu berjalan: P1 60%, P2 100%, P3 20%
  for i in 1..3 loop
    v := case i when 1 then p1 when 2 then p2 else p3 end;
    insert into public.boq_versions (project_id, jenis) values (v, 'awal') returning id into sec;
    insert into public.boq_sections (version_id, nomor, nama) values (sec, 'I', 'X');
    insert into public.boq_items (version_id, section_id, kode, uraian, volume, harga_satuan)
      select sec, id, 'I.1', 'Item', 1, 1000 from public.boq_sections where version_id = sec;
    perform public.fn_activate_boq_version(sec);
    select item_key into k from public.boq_items where version_id = sec;
    perform public.fn_submit_progress_report(v, w, jsonb_build_array(jsonb_build_object('item_key', k, 'percent', case i when 1 then 60 when 2 then 100 else 20 end)));
  end loop;
  -- laporan minggu sebelumnya hanya untuk P2 (50%): menguji "carry-forward" pada deret mingguan
  select item_key into k from public.boq_items where version_id = (select id from public.boq_versions where project_id = p2);
  perform public.fn_submit_progress_report(p2, w - 14, jsonb_build_array(jsonb_build_object('item_key', k, 'percent', 50)));

  -- 1. KPI untuk filter tahun 2026 (P1, P2, P4, P5): aktif 3 (P1,P2,P5)
  r := public.fn_dashboard(p_tahun => 2026, p_type => v_type);
  j := r -> 'kpi';
  if (j->>'jumlah')::int <> 3 or (j->>'aktif')::int <> 3 then raise exception 'GAGAL: jumlah/aktif = % / %', j->>'jumlah', j->>'aktif'; end if;
  if (j->>'selesai')::int <> 1 then raise exception 'GAGAL: selesai = %', j->>'selesai'; end if;
  if (j->>'nilai_kontrak')::numeric <> 600000000 then raise exception 'GAGAL: nilai kontrak = %', j->>'nilai_kontrak'; end if;
  if (j->>'berlaporan')::int <> 2 then raise exception 'GAGAL: cakupan berlaporan = %', j->>'berlaporan'; end if;
  -- aktual berbobot: (100*60 + 300*100)/400 = 90 ; target berbobot: 100 (P1,P2,P5 semuanya 100) ; deviasi: (100*-40 + 300*0)/400 = -10
  if abs((j->>'progres_aktual')::numeric - 90) > 0.001 then raise exception 'GAGAL: progres aktual = % (seharusnya 90)', j->>'progres_aktual'; end if;
  if abs((j->>'progres_target')::numeric - 100) > 0.001 then raise exception 'GAGAL: progres target = %', j->>'progres_target'; end if;
  if abs((j->>'deviasi')::numeric - (-10)) > 0.001 then raise exception 'GAGAL: deviasi = %', j->>'deviasi'; end if;
  if abs((j->>'nilai_terealisasi')::numeric - (100000000*0.6 + 300000000*1.0)) > 1 then raise exception 'GAGAL: nilai terealisasi = %', j->>'nilai_terealisasi'; end if;
  if (j->>'perlu_dilengkapi')::int <> 0 then raise exception 'GAGAL: perlu_dilengkapi'; end if;

  -- 2. Wilayah B saja = P3
  r := public.fn_dashboard(p_region => v_rb, p_type => v_type);
  if abs(((r->'kpi')->>'progres_aktual')::numeric - 20) > 0.001 or ((r->'kpi')->>'critical')::int <> 1 then
    raise exception 'GAGAL: wilayah B %', r->'kpi';
  end if;

  -- 3. Filter PM, jenis, area, status
  r := public.fn_dashboard(p_pm => v_pm1, p_type => v_type);
  if ((r->'kpi')->>'jumlah')::int <> 3 then raise exception 'GAGAL: filter PM+jenis = % (P1,P2,P5)', (r->'kpi')->>'jumlah'; end if;
  r := public.fn_dashboard(p_region => v_ra, p_type => v_type, p_status => 'completed');
  if ((r->'kpi')->>'jumlah')::int <> 1 or ((r->'kpi')->>'aktif')::int <> 0 then raise exception 'GAGAL: status completed %', r->'kpi'; end if;
  r := public.fn_dashboard(p_region => v_ra, p_type => v_type, p_status => 'semua');
  if ((r->'kpi')->>'jumlah')::int <> 4 then raise exception 'GAGAL: status semua wilayah A = %', (r->'kpi')->>'jumlah'; end if;

  -- 4. Kesehatan: P1 dan P3 critical (deviasi -40/-80), P2 on_track
  r := public.fn_dashboard(p_tahun => 2026, p_type => v_type);
  if ((r->'kpi')->>'critical')::int <> 1 then raise exception 'GAGAL: critical tahun 2026 = %', (r->'kpi')->>'critical'; end if;

  -- 5. Kinerja per wilayah / PM: wilayah UJI-A: nilai 600jt (P1+P2+P5; P4 tidak aktif); aktual berbobot 90
  select x into j from jsonb_array_elements((public.fn_dashboard(p_tahun => 2026, p_type => v_type)) -> 'grup' -> 'wilayah') x where x->>'grup' = 'UJI-A';
  if j is null or (j->>'n')::int <> 3 or abs((j->>'aktual')::numeric - 90) > 0.001 then raise exception 'GAGAL: grup wilayah UJI-A = %', j; end if;
  r := public.fn_dashboard(p_type => v_type);
  select x into j from jsonb_array_elements(r -> 'grup' -> 'pm') x where x->>'grup' = 'PM Uji 2';
  if j is null or (j->>'critical')::int <> 1 or abs((j->>'aktual')::numeric - 20) > 0.001 then raise exception 'GAGAL: grup PM Uji 2 = %', j; end if;
  if (r -> 'grup' -> 'pm' -> 0 ->> 'critical')::int < (r -> 'grup' -> 'pm' -> 1 ->> 'critical')::int then raise exception 'GAGAL: PM tidak diurutkan menurut critical'; end if;

  -- 6. Peringkat: progres tertinggi P2 (100); deviasi terburuk P3 (-80) lalu P1 (-40)
  r := public.fn_dashboard(p_type => v_type);
  if (r -> 'ranking_progres' -> 0 ->> 'kode') <> 'UJI10-2' then raise exception 'GAGAL: peringkat progres %', r -> 'ranking_progres' -> 0; end if;
  if (r -> 'ranking_deviasi' -> 0 ->> 'kode') <> 'UJI10-3' or (r -> 'ranking_deviasi' -> 1 ->> 'kode') <> 'UJI10-1' then raise exception 'GAGAL: peringkat deviasi %', r -> 'ranking_deviasi'; end if;

  -- 7. Panel tindakan: hanya proyek critical, terburuk dulu, dengan alasan (alert aktif)
  if jsonb_array_length(r -> 'aksi') <> 2 or (r -> 'aksi' -> 0 ->> 'kode') <> 'UJI10-3' then raise exception 'GAGAL: aksi %', r -> 'aksi'; end if;
  if jsonb_array_length(r -> 'aksi' -> 0 -> 'alasan') < 1 then raise exception 'GAGAL: alasan kosong'; end if;
  r := public.fn_dashboard(p_type => v_type, p_limit => 1);
  if jsonb_array_length(r -> 'aksi') <> 1 or jsonb_array_length(r -> 'ranking_progres') <> 1 then raise exception 'GAGAL: p_limit tidak berlaku'; end if;

  -- 8. Deret mingguan: panjang sesuai p_weeks; minggu berjalan target 100 dan aktual berbobot (100*60+300*100+600*20)/1000 = 48;
  --    dua minggu lalu (minggu ke-2 proyek, target 30): hanya P2 punya laporan (50) -> aktual 50
  r := public.fn_dashboard(p_type => v_type, p_weeks => 6);
  if jsonb_array_length(r -> 'series') <> 6 then raise exception 'GAGAL: panjang deret %', jsonb_array_length(r -> 'series'); end if;
  select x into j from jsonb_array_elements(r -> 'series') x where (x->>'minggu')::date = w;
  if abs((j->>'aktual')::numeric - 48) > 0.001 or abs((j->>'target')::numeric - 100) > 0.001 or (j->>'n_aktual')::int <> 3 then raise exception 'GAGAL: deret minggu berjalan %', j; end if;
  select x into j from jsonb_array_elements(r -> 'series') x where (x->>'minggu')::date = w - 14;
  if abs((j->>'aktual')::numeric - 50) > 0.001 or (j->>'n_aktual')::int <> 1 or abs((j->>'target')::numeric - 30) > 0.001 then raise exception 'GAGAL: deret dua minggu lalu %', j; end if;
  select x into j from jsonb_array_elements(r -> 'series') x where (x->>'minggu')::date = w - 35;
  -- (0015) proyek berjadwal yang belum dimulai dihitung target 0%, dan belum ada laporan: aktual tetap kosong
  if (j->>'target')::numeric <> 0 or (j->'aktual') <> 'null'::jsonb then raise exception 'GAGAL: deret sebelum proyek dimulai %', j; end if;

  -- 9. Komposisi dan filter tanpa hasil tidak menghasilkan galat
  r := public.fn_dashboard(p_tahun => 2026, p_type => v_type);
  if ((r -> 'komposisi' -> 'lifecycle') ->> 'completed')::int <> 1 then raise exception 'GAGAL: komposisi %', r -> 'komposisi'; end if;
  r := public.fn_dashboard(p_tahun => 1999, p_type => v_type);
  if ((r->'kpi')->>'jumlah')::int <> 0 or r -> 'series' is null or jsonb_array_length(r -> 'aksi') <> 0 or (r->'kpi')->'progres_aktual' <> 'null'::jsonb then raise exception 'GAGAL: filter kosong %', r->'kpi'; end if;

  raise exception 'LULUS: fn_dashboard berhasil (data uji dibatalkan otomatis)';
end $$;
