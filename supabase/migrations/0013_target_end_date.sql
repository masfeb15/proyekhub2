-- =====================================================================
-- 0013_target_end_date.sql  —  Project Controller (Tonggak 4B, perbaikan)
-- Pembuat target kini memakai TARGET SELESAI sebagai tanggal akhir proyek yang sedang berjalan
-- (planning/in_progress); tgl_bast hanya cadangan bila target selesai kosong. Untuk proyek selesai/batal
-- tetap tgl_bast lebih dulu. Sebelumnya tgl_bast selalu didahulukan sehingga proyek berjalan yang masih
-- membawa tanggal BA/BAST lama dari data impor mendapat target yang salah (sudah 100% jauh sebelum waktunya).
-- Pemicu proyek juga menghitung ulang target saat status berubah. Setelah fungsi diganti, target otomatis semua proyek dihitung ulang (target yang diubah manual dipertahankan).
-- Prasyarat: 0001-0012 sudah berhasil dijalankan.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.fn_generate_targets(p_project_id bigint, p_reset_manual boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_proj   public.projects;
  v_gains  numeric[];
  v_cum    numeric[] := array[0::numeric];
  v_total  numeric := 0;
  v_acc    numeric := 0;
  v_p      integer;
  v_days   date[];
  v_n      integer;
  v_end    date;
  v_wk     date;
  v_first  date;
  v_last   date;
  v_k      integer;
  v_x      numeric;
  v_i      integer;
  v_t      numeric;
  v_rows   integer := 0;
begin
  if auth.uid() is not null and not public.app_can_write() then
    raise exception 'Tidak berwenang membuat target' using errcode = '42501';
  end if;

  select * into v_proj from public.projects where id = p_project_id;
  if not found then raise exception 'Proyek tidak ditemukan'; end if;

  select array(select x::numeric from jsonb_array_elements_text(value) x) into v_gains
    from public.system_settings where key = 'target_phase_gains';
  if v_gains is null or coalesce(array_length(v_gains, 1), 0) = 0 then v_gains := array[10, 20, 30, 40]; end if;
  v_p := array_length(v_gains, 1);
  select sum(g) into v_total from unnest(v_gains) g;
  if v_total <= 0 then raise exception 'Pengaturan target_phase_gains tidak valid'; end if;
  for v_i in 1..v_p loop
    v_acc := v_acc + v_gains[v_i];
    v_cum := v_cum || (v_acc / v_total * 100);
  end loop;                                              -- v_cum[1]=0 ... v_cum[p+1]=100

  -- Proyek berjalan: target selesai (rencana) didahulukan; tanggal BAST hanya cadangan (sering berisi tanggal BA/opname lama).
  -- Proyek selesai/batal: tanggal BAST (aktual) didahulukan.
  v_end := case when v_proj.lifecycle_status in ('planning', 'in_progress')
                then coalesce(v_proj.target_selesai, v_proj.tgl_bast)
                else coalesce(v_proj.tgl_bast, v_proj.target_selesai) end;
  select array_agg(tanggal order by tanggal) into v_days from public.fn_working_days(v_proj.tgl_mulai, v_end);
  v_n := coalesce(cardinality(v_days), 0);

  if p_reset_manual then
    delete from public.progress_targets where project_id = p_project_id;
  end if;

  if v_n = 0 then
    delete from public.progress_targets where project_id = p_project_id and not is_manual;
    return 0;
  end if;

  v_first := date_trunc('week', v_proj.tgl_mulai)::date;
  v_last  := date_trunc('week', v_end)::date;

  -- Hapus target otomatis di luar rentang baru
  delete from public.progress_targets
   where project_id = p_project_id and not is_manual
     and (tanggal_minggu < v_first or tanggal_minggu > v_last);

  v_wk := v_first;
  while v_wk <= v_last loop
    select count(*) into v_k from unnest(v_days) d where d <= v_wk + 6;
    if v_k = 0 then
      v_t := 0;
    else
      v_x := v_k::numeric / v_n * v_p;
      v_i := floor(v_x)::integer;
      if v_i >= v_p then
        v_t := 100;
      else
        v_t := v_cum[v_i + 1] + (v_x - v_i) * (v_cum[v_i + 2] - v_cum[v_i + 1]);
      end if;
    end if;

    insert into public.progress_targets (project_id, tanggal_minggu, target_kumulatif, is_manual)
    values (p_project_id, v_wk, round(v_t, 4), false)
    on conflict (project_id, tanggal_minggu) do update
      set target_kumulatif = excluded.target_kumulatif, updated_at = now()
      where not public.progress_targets.is_manual;
    v_rows := v_rows + 1;
    v_wk := v_wk + 7;
  end loop;

  return v_rows;
end $function$;

-- Target kini bergantung pada status (berjalan vs selesai), jadi dihitung ulang juga saat status berubah.
create or replace function public.trg_projects_sync()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.bulk_import', true), '') = 'on' then
    return null;                       -- impor massal: target dan alert dihitung sekali di akhir (lihat 0007)
  end if;
  if tg_op = 'INSERT'
     or new.tgl_mulai is distinct from old.tgl_mulai
     or new.target_selesai is distinct from old.target_selesai
     or new.tgl_bast is distinct from old.tgl_bast
     or new.lifecycle_status is distinct from old.lifecycle_status then
    perform public.fn_generate_targets(new.id);
  end if;
  perform public.fn_evaluate_alerts(new.id);
  return null;
end $$;

-- Hitung ulang target otomatis seluruh proyek yang punya tanggal mulai.
select public.fn_generate_targets(p.id) from public.projects p
 where p.tgl_mulai is not null
   and (p.lifecycle_status in ('planning', 'in_progress') or exists (select 1 from public.progress_targets t where t.project_id = p.id));
