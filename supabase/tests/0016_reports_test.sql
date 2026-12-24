-- =====================================================================
-- 0016_reports_test.sql  —  uji fungsi data laporan (Tonggak 5A)
-- Jalankan dengan role postgres (tab BARU). Hasil benar: galat berawalan "LULUS" (data uji dibatalkan).
-- =====================================================================
do $$
declare
  v_admin uuid; v_type bigint; v_reg bigint; p1 bigint; p2 bigint; ver bigint; k uuid; r jsonb; j jsonb; ok boolean; n int;
  td date := current_date;
  w date := date_trunc('week', current_date)::date;
  d0 date := date_trunc('week', current_date)::date - 21;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);
  delete from public.work_calendar;

  insert into public.project_types (nama) values ('JENIS-UJI-16') returning id into v_type;
  insert into public.regions (nama) values ('UJI16-A') returning id into v_reg;
  insert into public.projects (kode, nama, type_id, region_id, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak, nilai_hpp, tertagih, progres_legacy)
  values ('UJI16-1', 'Satu', v_type, v_reg, 'in_progress', d0, d0 + 27, 400, 10, 20, 30) returning id into p1;
  insert into public.projects (kode, nama, type_id, region_id, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI16-2', 'Dua', v_type, v_reg, 'in_progress', d0, d0 + 27, 600) returning id into p2;

  insert into public.boq_versions (project_id, jenis) values (p1, 'awal') returning id into ver;
  insert into public.boq_sections (version_id, nomor, nama) values (ver, 'I', 'X');
  insert into public.boq_items (version_id, section_id, kode, uraian, volume, harga_satuan) select ver, id, 'I.1', 'a', 1, 1000 from public.boq_sections where version_id = ver;
  perform public.fn_activate_boq_version(ver);
  select item_key into k from public.boq_items where version_id = ver;
  perform public.fn_submit_progress_report(p1, w - 14, jsonb_build_array(jsonb_build_object('item_key', k, 'percent', 50)), 'lama');
  perform public.fn_submit_progress_report(p1, w, jsonb_build_array(jsonb_build_object('item_key', k, 'percent', 80)), 'baru');

  -- fn_report_projects
  r := public.fn_report_projects(p_type => v_type);
  if jsonb_array_length(r) <> 2 then raise exception 'GAGAL: jumlah baris = %', jsonb_array_length(r); end if;
  j := r -> 0;
  if j ->> 'kode' <> 'UJI16-1' or (j ->> 'aktual')::numeric <> 80 or (j ->> 'target_kini')::numeric <> 100 or (j ->> 'deviasi_kini')::numeric <> -20 then raise exception 'GAGAL: baris P1 %', j; end if;
  if (j ->> 'rab_total')::numeric <> 1000 or (j ->> 'nilai_hpp')::numeric <> 10 or (j ->> 'tertagih')::numeric <> 20 or (j ->> 'progres_legacy')::numeric <> 30 then raise exception 'GAGAL: kolom keuangan/RAB %', j; end if;
  if (j ->> 'tgl_laporan')::date <> w then raise exception 'GAGAL: tgl_laporan %', j ->> 'tgl_laporan'; end if;
  j := r -> 1;
  if j ->> 'aktual' is not null or (j ->> 'target_kini')::numeric <> 100 or j ->> 'deviasi_kini' is not null then raise exception 'GAGAL: baris P2 (belum dilaporkan) %', j; end if;
  if jsonb_array_length(public.fn_report_projects(p_type => v_type, p_limit => 1)) <> 1 then raise exception 'GAGAL: p_limit'; end if;
  if jsonb_array_length(public.fn_report_projects(p_type => v_type, p_region => v_reg + 999)) <> 0 then raise exception 'GAGAL: filter wilayah kosong'; end if;

  -- fn_report_groups: aktual berbobot hanya dari proyek yang dilaporkan; target dari semua yang berjadwal
  r := public.fn_report_groups('wilayah', p_type => v_type);
  j := r -> 0;
  if j ->> 'grup' <> 'UJI16-A' or (j ->> 'n')::int <> 2 or (j ->> 'nilai')::numeric <> 1000 then raise exception 'GAGAL: grup %', j; end if;
  if (j ->> 'aktual')::numeric <> 80 or (j ->> 'target')::numeric <> 100 or (j ->> 'deviasi')::numeric <> -20 or (j ->> 'berlaporan')::int <> 1 then raise exception 'GAGAL: angka grup %', j; end if;
  if abs((j ->> 'nilai_terealisasi')::numeric - 320) > 0.001 then raise exception 'GAGAL: terealisasi % (400 x 80%%)', j ->> 'nilai_terealisasi'; end if;
  ok := false; begin perform public.fn_report_groups('hack'); exception when others then ok := sqlerrm like '%tidak dikenal%'; end;
  if not ok then raise exception 'GAGAL: pengelompokan tidak valid harus ditolak'; end if;
  -- konsisten dengan fn_dashboard
  if abs(((public.fn_dashboard(p_type => v_type)) -> 'kpi' ->> 'progres_aktual')::numeric - (j ->> 'aktual')::numeric) > 0.001 then raise exception 'GAGAL: tidak konsisten dengan fn_dashboard'; end if;

  -- fn_report_progress_at
  r := public.fn_report_progress_at(array[p1, p2], w);
  if jsonb_array_length(r) <> 1 or (r -> 0 ->> 'tanggal_minggu')::date <> w or (r -> 0 ->> 'aktual')::numeric <> 80 or r -> 0 ->> 'catatan' <> 'baru' then raise exception 'GAGAL: progress_at(w) %', r; end if;
  r := public.fn_report_progress_at(array[p1, p2], w - 1);
  if (r -> 0 ->> 'tanggal_minggu')::date <> w - 14 or (r -> 0 ->> 'aktual')::numeric <> 50 then raise exception 'GAGAL: progress_at(w-1) %', r; end if;
  if jsonb_array_length(public.fn_report_progress_at(array[p1], w - 15)) <> 0 then raise exception 'GAGAL: sebelum laporan pertama harus kosong'; end if;

  -- fn_report_month / day / delay
  insert into public.milestones (project_id, nama, tanggal, tercapai, tgl_tercapai) values (p1, 'M1', td - 2, true, td);
  insert into public.milestones (project_id, nama, tanggal) values (p1, 'M2 terlambat', td - 5);
  insert into public.field_notes (project_id, jenis, judul, prioritas) values (p1, 'kendala', 'Pipa tertunda', 'sedang');
  insert into public.field_notes (project_id, jenis, judul) values (p1, 'catatan', 'Catatan biasa');
  insert into public.activities (project_id, nama, rencana_mulai, rencana_selesai, aktual_mulai, aktual_selesai, persen_selesai) values (p1, 'Selesai', td - 10, td - 3, td - 9, td, 100);
  insert into public.activities (project_id, nama, rencana_mulai, rencana_selesai) values (p1, 'Lewat', td - 30, td - 20);
  insert into public.activities (project_id, nama, rencana_mulai, rencana_selesai) values (p1, 'Hari ini', td - 1, td + 5);

  r := public.fn_report_month(array[p1, p2], date_trunc('month', td)::date, (date_trunc('month', td) + interval '1 month - 1 day')::date);
  j := (select x from jsonb_array_elements(r) x where (x ->> 'project_id')::bigint = p1);
  if (j ->> 'milestone')::int <> 1 or (j ->> 'kendala')::int <> 1 or (j ->> 'aktivitas_selesai')::int <> 1 then raise exception 'GAGAL: month %', j; end if;
  if (select (x ->> 'laporan')::int from jsonb_array_elements(r) x where (x ->> 'project_id')::bigint = p2) <> 0 then raise exception 'GAGAL: P2 tidak punya laporan'; end if;

  r := public.fn_report_day(array[p1, p2], td);
  if jsonb_array_length(r -> 'notes') <> 2 then raise exception 'GAGAL: catatan hari ini = %', jsonb_array_length(r -> 'notes'); end if;
  if not exists (select 1 from jsonb_array_elements(r -> 'activities') a where a ->> 'nama' = 'Hari ini') or exists (select 1 from jsonb_array_elements(r -> 'activities') a where a ->> 'nama' in ('Selesai', 'Lewat')) then
    raise exception 'GAGAL: aktivitas yang berjalan hari ini %', r -> 'activities';
  end if;
  r := public.fn_report_day(array[p1], td - 40);
  if jsonb_array_length(r -> 'notes') <> 0 then raise exception 'GAGAL: tanggal lain harus kosong'; end if;

  r := public.fn_report_delay(array[p1, p2]);
  if not exists (select 1 from jsonb_array_elements(r -> 'activities') a where a ->> 'nama' = 'Lewat' and a ->> 'status' = 'terlambat') then raise exception 'GAGAL: aktivitas terlambat %', r -> 'activities'; end if;
  if jsonb_array_length(r -> 'milestones') <> 1 or r -> 'milestones' -> 0 ->> 'nama' <> 'M2 terlambat' then raise exception 'GAGAL: milestone terlambat %', r -> 'milestones'; end if;

  -- viewer boleh membaca laporan; anon tidak punya hak eksekusi
  if not has_function_privilege('authenticated', 'public.fn_report_projects(bigint,bigint,bigint,bigint,integer,text,integer)', 'execute') then raise exception 'GAGAL: authenticated harus boleh menjalankan'; end if;
  if has_function_privilege('anon', 'public.fn_report_projects(bigint,bigint,bigint,bigint,integer,text,integer)', 'execute') then raise exception 'GAGAL: anon tidak boleh menjalankan'; end if;

  raise exception 'LULUS: fungsi data laporan berhasil (data uji dibatalkan otomatis)';
end $$;
