-- =====================================================================
-- 0011_dashboard_refine_test.sql  —  uji penyempurnaan dashboard (Tonggak 4A)
-- Jalankan dengan role postgres (tab BARU). Hasil benar: galat berawalan "LULUS" (data uji dibatalkan).
-- =====================================================================
do $$
declare
  v_admin uuid; r jsonb; j jsonb; v_ra bigint; v_type bigint; v_pm bigint;
  p1 bigint; p2 bigint; p3 bigint; p4 bigint; p5 bigint; v bigint; k uuid; sec bigint; i integer; n boolean;
  d0 date := date_trunc('week', current_date)::date - 21;      -- Senin 3 minggu lalu; proyek 4 minggu (minggu ini target 100)
  w  date := date_trunc('week', current_date)::date;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);
  delete from public.work_calendar;
  update public.system_settings set value = 'false'::jsonb where key = 'cuti_bersama_is_holiday';

  insert into public.regions (nama) values ('UJI11-A') returning id into v_ra;
  insert into public.project_types (nama) values ('JENIS-UJI-11') returning id into v_type;
  insert into public.project_managers (nama) values ('PM Uji 11') returning id into v_pm;

  -- P1 60%, P2 100% (dilaporkan; target minggu ini 100), P3 punya jadwal tetapi belum dilaporkan (bertarget, tanpa alert besar),
  -- P4 hanya tgl_mulai + tgl_bast (tanpa target_selesai), P5 tanpa tanggal sama sekali.
  insert into public.projects (kode, nama, region_id, type_id, pm_id, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI11-1', 'P1', v_ra, v_type, v_pm, 'in_progress', d0, d0 + 27, 100000000) returning id into p1;
  insert into public.projects (kode, nama, region_id, type_id, pm_id, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI11-2', 'P2', v_ra, v_type, v_pm, 'in_progress', d0, d0 + 27, 300000000) returning id into p2;
  insert into public.projects (kode, nama, region_id, type_id, pm_id, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI11-3', 'P3', v_ra, v_type, v_pm, 'in_progress', d0 + 7, d0 + 7 + 200, 200000000) returning id into p3;   -- jauh dari deadline: tidak ada alert
  insert into public.projects (kode, nama, region_id, type_id, pm_id, lifecycle_status, tgl_mulai, tgl_bast, nilai_kontrak)
  values ('UJI11-4', 'P4 BAST saja', v_ra, v_type, v_pm, 'in_progress', d0, d0 + 27, 400000000) returning id into p4;
  insert into public.projects (kode, nama, region_id, type_id, pm_id, lifecycle_status, nilai_kontrak)
  values ('UJI11-5', 'P5 tanpa tanggal', v_ra, v_type, v_pm, 'in_progress', 500000000) returning id into p5;

  for i in 1..2 loop
    v := case i when 1 then p1 else p2 end;
    insert into public.boq_versions (project_id, jenis) values (v, 'awal') returning id into sec;
    insert into public.boq_sections (version_id, nomor, nama) values (sec, 'I', 'X');
    insert into public.boq_items (version_id, section_id, kode, uraian, volume, harga_satuan)
      select sec, id, 'I.1', 'Item', 1, 1000 from public.boq_sections where version_id = sec;
    perform public.fn_activate_boq_version(sec);
    select item_key into k from public.boq_items where version_id = sec;
    perform public.fn_submit_progress_report(v, w, jsonb_build_array(jsonb_build_object('item_key', k, 'percent', case i when 1 then 60 else 100 end)));
  end loop;

  -- 1. perlu_dilengkapi selaras dengan pembuat target: hanya P5 (tanpa tanggal)
  select count(*) into i from public.v_projects_list where kode like 'UJI11-%' and perlu_dilengkapi;
  if i <> 1 then raise exception 'GAGAL: perlu_dilengkapi = % (seharusnya hanya P5)', i; end if;
  select exists (select 1 from public.v_projects_list where kode = 'UJI11-4' and perlu_dilengkapi) into n;
  if n then raise exception 'GAGAL: proyek dengan tgl_mulai + tgl_bast ditandai belum lengkap'; end if;
  if (select count(*) from public.progress_targets where project_id = p4) = 0 then raise exception 'GAGAL: proyek BAST-saja seharusnya punya target'; end if;

  -- 2. KPI
  r := public.fn_dashboard(p_type => v_type); j := r -> 'kpi';
  if (j->>'aktif')::int <> 5 then raise exception 'GAGAL: aktif = %', j->>'aktif'; end if;
  if (j->>'berlaporan')::int <> 2 then raise exception 'GAGAL: berlaporan = %', j->>'berlaporan'; end if;
  -- bertarget: P1, P2, P3?, P4  (P3 mulai minggu depan dari d0+7 -> sudah berjalan: target ada), P5 tidak
  if (j->>'bertarget')::int <> 4 then raise exception 'GAGAL: bertarget = % (P1-P4)', j->>'bertarget'; end if;
  if (j->>'perlu_dilengkapi')::int <> 1 then raise exception 'GAGAL: perlu_dilengkapi kpi = %', j->>'perlu_dilengkapi'; end if;
  -- aktual berbobot: (100*60 + 300*100)/400 = 90
  if abs((j->>'progres_aktual')::numeric - 90) > 0.001 then raise exception 'GAGAL: aktual = %', j->>'progres_aktual'; end if;
  -- deviasi hanya pada proyek yang punya keduanya (P1,P2): (100*(60-100) + 300*(100-100))/400 = -10
  if abs((j->>'deviasi')::numeric - (-10)) > 0.001 then raise exception 'GAGAL: deviasi = %', j->>'deviasi'; end if;
  -- target minggu ini: P1,P2,P4 = 100 ; P3 (mulai d0+7, 200 hari) kecil -> hitung dari tabel
  declare v_t3 numeric; v_exp numeric; begin
    select target_kumulatif into v_t3 from public.progress_targets where project_id = p3 and tanggal_minggu = w;
    v_exp := (100000000::numeric*100 + 300000000::numeric*100 + 400000000::numeric*100 + 200000000::numeric*coalesce(v_t3, 0)) / 1000000000.0;
    if abs((j->>'progres_target')::numeric - v_exp) > 0.001 then raise exception 'GAGAL: target = % (seharusnya %)', j->>'progres_target', v_exp; end if;
  end;

  -- 3. "On Track" hanya yang dilaporkan; yang belum dilaporkan dan tanpa alert -> belum_lapor
  if (j->>'critical')::int <> 1 then raise exception 'GAGAL: critical = %', j->>'critical'; end if;      -- P1 (-40)
  if (j->>'on_track')::int <> 1 then raise exception 'GAGAL: on_track = % (hanya P2)', j->>'on_track'; end if;
  if (j->>'belum_lapor')::int + (j->>'warning')::int <> 3 then raise exception 'GAGAL: belum_lapor + warning = %', (j->>'belum_lapor')::int + (j->>'warning')::int; end if;
  if (j->>'on_track')::int + (j->>'belum_lapor')::int + (j->>'warning')::int + (j->>'critical')::int <> (j->>'aktif')::int then
    raise exception 'GAGAL: komponen kesehatan tidak berjumlah proyek aktif';
  end if;

  -- 4. Kelompok: target memakai target minggu ini (tidak null walau proyek belum dilaporkan)
  select x into j from jsonb_array_elements(r -> 'grup' -> 'wilayah') x where x->>'grup' = 'UJI11-A';
  if j is null or (j->>'n')::int <> 5 or (j->'target') = 'null'::jsonb or abs((j->>'aktual')::numeric - 90) > 0.001 then raise exception 'GAGAL: grup wilayah %', j; end if;
  if (j->>'belum_lapor') is null then raise exception 'GAGAL: grup tanpa belum_lapor'; end if;

  -- 5. Proyek lampau: target setelah rentang = 100; proyek belum mulai = 0
  update public.projects set tgl_mulai = d0 - 60, target_selesai = d0 - 10 where id = p3;
  r := public.fn_dashboard(p_type => v_type);
  select count(*) into i from public.progress_targets where project_id = p3;
  if i = 0 then raise exception 'GAGAL: target P3 hilang setelah ubah tanggal'; end if;

  raise exception 'LULUS: penyempurnaan fn_dashboard berhasil (data uji dibatalkan otomatis)';
end $$;
