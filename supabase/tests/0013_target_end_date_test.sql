-- =====================================================================
-- 0013_target_end_date_test.sql  —  uji tanggal akhir pembuat target (Tonggak 4B)
-- Jalankan dengan role postgres (tab BARU). Hasil benar: galat berawalan "LULUS" (data uji dibatalkan).
-- =====================================================================
do $$
declare
  v_admin uuid; p1 bigint; p2 bigint; p3 bigint; m date; last_wk date; n integer;
  d0 date := date_trunc('week', current_date)::date - 28;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);
  delete from public.work_calendar;

  -- proyek BERJALAN: target selesai +30 hari, tgl_bast lama (BA/opname) 20 hari lalu -> akhir harus target selesai
  insert into public.projects (kode, nama, lifecycle_status, tgl_mulai, target_selesai, tgl_bast, nilai_kontrak)
  values ('UJI13-1', 'Berjalan', 'in_progress', d0, current_date + 30, current_date - 20, 1) returning id into p1;
  select max(tanggal_minggu) into last_wk from public.progress_targets where project_id = p1;
  if last_wk <> date_trunc('week', current_date + 30)::date then raise exception 'GAGAL: proyek berjalan berakhir minggu % (seharusnya minggu target selesai %)', last_wk, date_trunc('week', current_date + 30)::date; end if;
  if (select target_kumulatif from public.progress_targets where project_id = p1 and tanggal_minggu = last_wk) <> 100 then raise exception 'GAGAL: minggu terakhir bukan 100%%'; end if;

  -- proyek berjalan tanpa target selesai: cadangan tgl_bast
  insert into public.projects (kode, nama, lifecycle_status, tgl_mulai, tgl_bast, nilai_kontrak)
  values ('UJI13-2', 'Cadangan BAST', 'in_progress', d0, current_date + 14, 1) returning id into p2;
  select max(tanggal_minggu) into last_wk from public.progress_targets where project_id = p2;
  if last_wk <> date_trunc('week', current_date + 14)::date then raise exception 'GAGAL: cadangan BAST minggu terakhir = %', last_wk; end if;

  -- proyek SELESAI: tgl_bast didahulukan
  insert into public.projects (kode, nama, lifecycle_status, tgl_mulai, target_selesai, tgl_bast, nilai_kontrak)
  values ('UJI13-3', 'Selesai', 'completed', d0, current_date + 60, current_date - 3, 1) returning id into p3;
  select max(tanggal_minggu) into last_wk from public.progress_targets where project_id = p3;
  if last_wk <> date_trunc('week', current_date - 3)::date then raise exception 'GAGAL: proyek selesai berakhir minggu % (seharusnya minggu BAST)', last_wk; end if;

  -- mengubah status dari berjalan ke selesai menghitung ulang akhir ke BAST
  update public.projects set lifecycle_status = 'completed' where id = p1;
  select max(tanggal_minggu) into last_wk from public.progress_targets where project_id = p1;
  if last_wk <> date_trunc('week', current_date - 20)::date then raise exception 'GAGAL: setelah selesai, akhir = % (seharusnya minggu BAST)', last_wk; end if;
  update public.projects set lifecycle_status = 'in_progress' where id = p1;
  select max(tanggal_minggu) into last_wk from public.progress_targets where project_id = p1;
  if last_wk <> date_trunc('week', current_date + 30)::date then raise exception 'GAGAL: kembali berjalan, akhir = %', last_wk; end if;

  -- target manual dipertahankan saat dihitung ulang
  update public.progress_targets set target_kumulatif = 42, is_manual = true where project_id = p1 and tanggal_minggu = d0;
  perform public.fn_generate_targets(p1);
  if (select target_kumulatif from public.progress_targets where project_id = p1 and tanggal_minggu = d0) <> 42 then raise exception 'GAGAL: target manual tertimpa'; end if;

  -- pemulihan massal (seperti isi migrasi) tidak menimbulkan galat
  select count(*) into n from (select public.fn_generate_targets(id) from public.projects where kode like 'UJI13-%') x;
  if n <> 3 then raise exception 'GAGAL: hitung ulang massal = %', n; end if;

  raise exception 'LULUS: tanggal akhir pembuat target sesuai aturan baru (data uji dibatalkan otomatis)';
end $$;
