-- =====================================================================
-- 0015_alert_progress_dashboard_series_test.sql  —  uji alert dengan progres sistem lama dan deret target dashboard
-- Jalankan dengan role postgres (tab BARU). Hasil benar: galat berawalan "LULUS" (data uji dibatalkan).
-- =====================================================================
do $$
declare
  v_admin uuid; v_type bigint; p1 bigint; p2 bigint; p3 bigint; p4 bigint; p5 bigint; p6 bigint; ver bigint; k uuid; msg text; r jsonb; kt numeric; st numeric;
  td date := current_date;
  w date := date_trunc('week', current_date)::date;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);
  delete from public.work_calendar;

  -- pembantu format
  if public.fmt1(79.54) <> '79,5' or public.fmt1(0) <> '0,0' then raise exception 'GAGAL: fmt1 = % / %', public.fmt1(79.54), public.fmt1(0); end if;
  if public.tgl_id(date '2026-08-01') <> '1 Agu 2026' or public.tgl_id(date '2026-10-30') <> '30 Okt 2026' or public.tgl_id(date '2026-05-09') <> '9 Mei 2026' then raise exception 'GAGAL: tgl_id'; end if;

  insert into public.project_types (nama) values ('JENIS-UJI-15') returning id into v_type;

  -- P1: lewat target 10 hari, progres sistem lama 95, tanpa laporan
  insert into public.projects (kode, nama, type_id, lifecycle_status, tgl_mulai, target_selesai, progres_legacy, nilai_kontrak)
  values ('UJI15-1', 'Lewat legacy', v_type, 'in_progress', td - 60, td - 10, 95, 100) returning id into p1;
  select a.pesan into msg from public.alerts a join public.alert_rules r on r.id = a.rule_id where a.project_id = p1 and r.kode = 'LEWAT_TARGET_SELESAI' and a.diselesaikan_pada is null;
  if msg is null then raise exception 'GAGAL: alert lewat target tidak muncul untuk P1'; end if;
  if msg not like '%progres 95,0%% (data sistem lama)' then raise exception 'GAGAL: pesan P1 = %', msg; end if;
  if msg not like '%(' || public.tgl_id(td - 10) || ')%' then raise exception 'GAGAL: tanggal pada pesan P1 = %', msg; end if;

  -- P2: lewat target, tanpa progres lama dan tanpa laporan -> 0,0% tanpa keterangan
  insert into public.projects (kode, nama, type_id, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI15-2', 'Lewat tanpa data', v_type, 'in_progress', td - 60, td - 10, 100) returning id into p2;
  select a.pesan into msg from public.alerts a join public.alert_rules r on r.id = a.rule_id where a.project_id = p2 and r.kode = 'LEWAT_TARGET_SELESAI' and a.diselesaikan_pada is null;
  if msg not like '%progres 0,0%' or msg like '%sistem lama%' then raise exception 'GAGAL: pesan P2 = %', msg; end if;

  -- P3: mendekati deadline (5 hari), progres lama 50 -> peringatan; P4: progres lama 95 -> tidak ada peringatan
  insert into public.projects (kode, nama, type_id, lifecycle_status, tgl_mulai, target_selesai, progres_legacy, nilai_kontrak)
  values ('UJI15-3', 'Dekat 50', v_type, 'in_progress', td - 30, td + 5, 50, 100) returning id into p3;
  insert into public.projects (kode, nama, type_id, lifecycle_status, tgl_mulai, target_selesai, progres_legacy, nilai_kontrak)
  values ('UJI15-4', 'Dekat 95', v_type, 'in_progress', td - 30, td + 5, 95, 100) returning id into p4;
  select a.pesan into msg from public.alerts a join public.alert_rules r on r.id = a.rule_id where a.project_id = p3 and r.kode = 'MENDEKATI_DEADLINE' and a.diselesaikan_pada is null;
  if msg is null or msg not like '%progres baru 50,0%' or msg not like '%(data sistem lama)' then raise exception 'GAGAL: pesan P3 = %', msg; end if;
  if exists (select 1 from public.alerts a join public.alert_rules r on r.id = a.rule_id where a.project_id = p4 and r.kode = 'MENDEKATI_DEADLINE' and a.diselesaikan_pada is null) then
    raise exception 'GAGAL: P4 (progres lama 95%%) seharusnya tidak diperingatkan mendekati deadline';
  end if;

  -- P5: lewat target, punya laporan 40% dan progres lama 95 -> laporan yang dipakai, tanpa keterangan sistem lama
  insert into public.projects (kode, nama, type_id, lifecycle_status, tgl_mulai, target_selesai, progres_legacy, nilai_kontrak)
  values ('UJI15-5', 'Lewat berlaporan', v_type, 'in_progress', td - 60, td - 10, 95, 100) returning id into p5;
  insert into public.boq_versions (project_id, jenis) values (p5, 'awal') returning id into ver;
  insert into public.boq_sections (version_id, nomor, nama) values (ver, 'I', 'X');
  insert into public.boq_items (version_id, section_id, kode, uraian, volume, harga_satuan) select ver, id, 'I.1', 'a', 1, 10 from public.boq_sections where version_id = ver;
  perform public.fn_activate_boq_version(ver);
  select item_key into k from public.boq_items where version_id = ver;
  perform public.fn_submit_progress_report(p5, w, jsonb_build_array(jsonb_build_object('item_key', k, 'percent', 40)));
  select a.pesan into msg from public.alerts a join public.alert_rules r on r.id = a.rule_id where a.project_id = p5 and r.kode = 'LEWAT_TARGET_SELESAI' and a.diselesaikan_pada is null;
  if msg not like '%progres 40,0%' or msg like '%sistem lama%' then raise exception 'GAGAL: pesan P5 = %', msg; end if;

  -- P6: jadwal belum dimulai (mulai +30 hari)
  insert into public.projects (kode, nama, type_id, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI15-6', 'Belum mulai', v_type, 'in_progress', td + 30, td + 90, 100) returning id into p6;

  -- Deret portofolio: titik minggu berjalan sama dengan KPI target (aturan sama: belum mulai 0, sudah berakhir 100)
  r := public.fn_dashboard(p_type => v_type, p_weeks => 4);
  kt := (r -> 'kpi' ->> 'progres_target')::numeric;
  select (s ->> 'target')::numeric into st from jsonb_array_elements(r -> 'series') s where (s ->> 'minggu')::date = w;
  if st is null or abs(st - kt) > 0.001 then raise exception 'GAGAL: deret minggu berjalan = % tetapi KPI target = %', st, kt; end if;
  -- harapan: P1, P2, P5 = 100 ; P6 = 0 ; P3, P4 dari tabel target minggu ini ; bobot sama (100)
  declare v3 numeric; v4 numeric; exp numeric; begin
    select target_kumulatif into v3 from public.progress_targets where project_id = p3 and tanggal_minggu = w;
    select target_kumulatif into v4 from public.progress_targets where project_id = p4 and tanggal_minggu = w;
    exp := (100 + 100 + coalesce(v3, 0) + coalesce(v4, 0) + 100 + 0) / 6.0;
    if abs(kt - exp) > 0.01 then raise exception 'GAGAL: KPI target = % (seharusnya %)', kt, exp; end if;
  end;
  -- minggu-minggu sebelumnya: proyek yang sudah lewat target tetap 100, P6 tetap 0 -> deret tidak turun karena perubahan populasi
  if (select count(*) from jsonb_array_elements(r -> 'series') s where (s ->> 'n_target')::int <> 6) > 0 then
    raise exception 'GAGAL: jumlah proyek bertarget per minggu berubah-ubah: %', (select jsonb_agg(s -> 'n_target') from jsonb_array_elements(r -> 'series') s);
  end if;
  -- deret target tidak menurun
  if exists (select 1 from (select (s ->> 'target')::numeric t, lag((s ->> 'target')::numeric) over (order by s ->> 'minggu') pr from jsonb_array_elements(r -> 'series') s) x where t < pr - 0.0001) then
    raise exception 'GAGAL: deret target portofolio menurun: %', r -> 'series';
  end if;

  raise exception 'LULUS: alert memakai progres sistem lama dan deret target selaras dengan KPI (data uji dibatalkan otomatis)';
end $$;
