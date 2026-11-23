-- =====================================================================
-- 0005_functions.sql  —  Project Controller (Tahap 3, langkah E)
-- Isi: hari kerja, target otomatis (10/30/60/100 berdasarkan hari kerja), evaluasi
--      alert, status kesehatan proyek, dan pemicu otomatis.
-- Prasyarat: 0001-0004 sudah berhasil dijalankan.
-- Penjadwalan harian (pg_cron) ada di berkas terpisah: 0005b_cron.sql.
-- =====================================================================

-- ---------- 1. HARI KERJA --------------------------------------------
-- Hari kerja = hari pada pengaturan work_days (ISO: 1=Senin..7=Minggu), dikurangi
-- tanggal di work_calendar. Cuti bersama dikurangi hanya jika cuti_bersama_is_holiday = true.
create or replace function public.fn_working_days(p_from date, p_to date)
returns table (tanggal date)
language sql stable set search_path = public as $$
  with s as (
    select coalesce((select value from public.system_settings where key = 'work_days'), '[1,2,3,4,5,6]'::jsonb) as wd,
           coalesce((select (value #>> '{}')::boolean from public.system_settings where key = 'cuti_bersama_is_holiday'), true) as cb
  )
  select g::date
  from s, generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g
  where s.wd @> to_jsonb(extract(isodow from g)::int)
    and not exists (
      select 1 from public.work_calendar c
       where c.tanggal = g::date and (c.jenis <> 'cuti_bersama' or s.cb)
    )
$$;

-- ---------- 2. TARGET OTOMATIS ---------------------------------------
-- Rentang: tgl_mulai s/d tgl_bast (jika ada) atau target_selesai.
-- Hari kerja dibagi menjadi N fase sama panjang (target_phase_gains, default 10/20/30/40),
-- kumulatif 10/30/60/100; naik linear di dalam fase. Target mingguan = nilai pada hari
-- kerja terakhir minggu itu. Baris is_manual = true tidak ditimpa (kecuali p_reset_manual).
-- Mengembalikan jumlah minggu yang dihasilkan.
create or replace function public.fn_generate_targets(p_project_id bigint, p_reset_manual boolean default false)
returns integer
language plpgsql security definer set search_path = public as $$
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

  v_end := coalesce(v_proj.tgl_bast, v_proj.target_selesai);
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
end $$;

-- Pemicu: target dibuat saat proyek dibuat atau tanggal berubah; alert dihitung ulang
-- juga saat status siklus hidup berubah.
create or replace function public.trg_projects_sync()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT'
     or new.tgl_mulai is distinct from old.tgl_mulai
     or new.target_selesai is distinct from old.target_selesai
     or new.tgl_bast is distinct from old.tgl_bast then
    perform public.fn_generate_targets(new.id);
  end if;
  perform public.fn_evaluate_alerts(new.id);
  return null;
end $$;

-- ---------- 3. VIEW: TARGET DAN STATUS KESEHATAN ---------------------
-- Dibuat ulang agar minggu setelah rentang target memakai target 100%.
drop view public.v_project_latest;
drop view public.v_project_deviation;

create view public.v_project_deviation with (security_invoker = true) as
select
  p.report_id, p.project_id, p.tanggal_minggu, p.aktual_kumulatif, p.reported_progress,
  tg.target_kumulatif,
  p.aktual_kumulatif - tg.target_kumulatif as deviasi,
  p.aktual_kumulatif - lag(p.aktual_kumulatif) over (partition by p.project_id order by p.tanggal_minggu) as kenaikan_mingguan
from public.v_project_progress p
left join public.progress_targets t on t.project_id = p.project_id and t.tanggal_minggu = p.tanggal_minggu
cross join lateral (
  select coalesce(
           t.target_kumulatif,
           case when p.tanggal_minggu > (select max(x.tanggal_minggu) from public.progress_targets x where x.project_id = p.project_id)
                then 100::numeric end) as target_kumulatif
) tg;

create view public.v_project_latest with (security_invoker = true) as
select distinct on (project_id) *
from public.v_project_deviation
order by project_id, tanggal_minggu desc;

-- health_status = level terburuk di antara alert aktif; null untuk proyek completed/cancelled
create or replace view public.v_project_health with (security_invoker = true) as
select
  p.id as project_id, p.kode, p.nama, p.lifecycle_status,
  (case
     when p.lifecycle_status in ('completed', 'cancelled') then null
     when exists (select 1 from public.alerts a where a.project_id = p.id and a.diselesaikan_pada is null and a.level = 'critical') then 'critical'
     when exists (select 1 from public.alerts a where a.project_id = p.id and a.diselesaikan_pada is null and a.level = 'warning') then 'warning'
     else 'on_track'
   end)::public.health_status as health_status,
  (select count(*) from public.alerts a where a.project_id = p.id and a.diselesaikan_pada is null) as alert_aktif
from public.projects p;

-- ---------- 4. KANDIDAT ALERT (view) ---------------------------------
-- Kondisi alert yang seharusnya aktif saat ini. Dipakai fn_evaluate_alerts; boleh dilihat
-- langsung untuk pratinjau: select * from public.v_alert_candidates;
create or replace view public.v_alert_candidates with (security_invoker = true) as
with proj as (
  select * from public.projects where lifecycle_status in ('planning', 'in_progress')
), rules as (
  select * from public.alert_rules where is_active
), latest as (
  select * from public.v_project_latest
)
-- 1. Progres aktual di bawah target
select p.id as project_id, r.id as rule_id,
       (case when l.deviasi <= (r.parameter ->> 'critical')::numeric then 'critical' else 'warning' end)::public.alert_level as level,
       format('Progres aktual %s%% di bawah target %s%% (deviasi %s poin)',
              round(l.aktual_kumulatif, 1), round(l.target_kumulatif, 1), round(l.deviasi, 1)) as pesan,
       null::bigint as ref_id
from proj p
join rules r on r.kode = 'DEVIASI_NEGATIF'
join latest l on l.project_id = p.id
where l.deviasi is not null and l.deviasi <= (r.parameter ->> 'warning')::numeric
union all
-- 2. Progres tidak naik selama N laporan terakhir
select p.id, r.id, r.level,
       format('Progres tidak meningkat selama %s laporan terakhir (aktual %s%%)',
              r.parameter ->> 'minggu', round(l.aktual_kumulatif, 1)),
       null::bigint
from proj p
join rules r on r.kode = 'PROGRES_STAGNAN'
join latest l on l.project_id = p.id
where l.aktual_kumulatif < 100
  and (select count(*) filter (where x.kenaikan_mingguan <= 0)
         from (select d.kenaikan_mingguan from public.v_project_deviation d
                where d.project_id = p.id order by d.tanggal_minggu desc
                limit (r.parameter ->> 'minggu')::integer) x) = (r.parameter ->> 'minggu')::integer
union all
-- 3. Melewati target selesai
select p.id, r.id, r.level,
       format('Melewati target selesai (%s) selama %s hari; progres %s%%',
              to_char(p.target_selesai, 'DD Mon YYYY'), current_date - p.target_selesai,
              round(coalesce(l.aktual_kumulatif, 0), 1)),
       null::bigint
from proj p
join rules r on r.kode = 'LEWAT_TARGET_SELESAI'
left join latest l on l.project_id = p.id
where current_date > p.target_selesai and coalesce(l.aktual_kumulatif, 0) < 100
union all
-- 4. Mendekati deadline dengan progres masih rendah
select p.id, r.id, r.level,
       format('Sisa %s hari menuju target selesai, progres baru %s%% (batas %s%%)',
              p.target_selesai - current_date, round(coalesce(l.aktual_kumulatif, 0), 1), r.parameter ->> 'progres_min'),
       null::bigint
from proj p
join rules r on r.kode = 'MENDEKATI_DEADLINE'
left join latest l on l.project_id = p.id
where current_date between p.target_selesai - (r.parameter ->> 'hari')::integer and p.target_selesai
  and coalesce(l.aktual_kumulatif, 0) < (r.parameter ->> 'progres_min')::numeric
union all
-- 5. Aktivitas jadwal terlambat
select p.id, r.id,
       (case when c.jumlah >= (r.parameter ->> 'critical_jumlah')::integer then 'critical' else r.level::text end)::public.alert_level,
       format('%s aktivitas jadwal terlambat', c.jumlah),
       null::bigint
from proj p
join rules r on r.kode = 'AKTIVITAS_TERLAMBAT'
join lateral (select count(*) as jumlah from public.v_activity_status a
               where a.project_id = p.id and a.status = 'terlambat') c on c.jumlah > 0
union all
-- 6. Kendala prioritas tinggi yang belum selesai (satu alert per kendala)
select p.id, r.id, r.level,
       format('Kendala prioritas tinggi: %s', n.judul),
       n.id
from proj p
join rules r on r.kode = 'KENDALA_TINGGI_TERBUKA'
join public.field_notes n on n.project_id = p.id
where n.jenis = 'kendala' and n.prioritas = 'tinggi' and n.status <> 'selesai';

-- ---------- 5. EVALUASI ALERT ----------------------------------------
-- Membuka alert baru, memperbarui level/pesan alert yang masih aktif, dan menutup
-- alert yang kondisinya sudah pulih. p_project_id null = semua proyek.
-- Mengembalikan jumlah alert yang baru dibuka.
create or replace function public.fn_evaluate_alerts(p_project_id bigint default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_opened integer;
begin
  if auth.uid() is not null and not public.app_can_write() then
    raise exception 'Tidak berwenang mengevaluasi alert' using errcode = '42501';
  end if;

  with ins as (
    insert into public.alerts (project_id, rule_id, level, pesan, ref_id)
    select c.project_id, c.rule_id, c.level, c.pesan, c.ref_id
      from public.v_alert_candidates c
     where p_project_id is null or c.project_id = p_project_id
    on conflict (project_id, rule_id, (coalesce(ref_id, 0))) where diselesaikan_pada is null
    do update set level = excluded.level, pesan = excluded.pesan
    returning (xmax = 0) as is_new
  )
  select count(*) filter (where is_new) into v_opened from ins;

  update public.alerts a
     set diselesaikan_pada = now()
   where a.diselesaikan_pada is null
     and (p_project_id is null or a.project_id = p_project_id)
     and not exists (
       select 1 from public.v_alert_candidates c
        where c.project_id = a.project_id and c.rule_id = a.rule_id
          and coalesce(c.ref_id, 0) = coalesce(a.ref_id, 0));

  return coalesce(v_opened, 0);
end $$;

-- Pemicu: kendala dan aktivitas yang berubah langsung memicu evaluasi proyeknya
create or replace function public.trg_eval_alerts()
returns trigger language plpgsql as $$
begin
  perform public.fn_evaluate_alerts(coalesce(new.project_id, old.project_id));
  return null;
end $$;

-- ---------- 6. FUNGSI KIRIM LAPORAN (diperbarui) ---------------------
-- Sama seperti langkah C, ditambah: status planning -> in_progress otomatis dan evaluasi alert.
create or replace function public.fn_submit_progress_report(
  p_project_id           bigint,
  p_tanggal_minggu       date,
  p_items                jsonb default '[]'::jsonb,
  p_catatan              text default null,
  p_expected_updated_at  timestamptz default null
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_project  public.projects;
  v_version  bigint;
  v_existing public.progress_reports;
  v_has      boolean;
  v_prev     bigint;
  v_report   bigint;
  v_n        integer;
  v_bad      text;
  v_prog     numeric;
begin
  if not public.app_can_write() then
    raise exception 'Tidak berwenang mengirim laporan progres' using errcode = '42501';
  end if;
  p_items := coalesce(p_items, '[]'::jsonb);

  if extract(isodow from p_tanggal_minggu) <> 1 then
    raise exception 'Tanggal minggu harus hari Senin (awal minggu)';
  end if;
  if p_tanggal_minggu > date_trunc('week', current_date)::date then
    raise exception 'Tidak dapat melaporkan minggu yang belum dimulai';
  end if;

  select * into v_project from public.projects where id = p_project_id;
  if not found then raise exception 'Proyek tidak ditemukan'; end if;
  if v_project.lifecycle_status = 'cancelled' then
    raise exception 'Proyek berstatus cancelled tidak dapat dilaporkan';
  end if;

  select id into v_version from public.boq_versions where project_id = p_project_id and status = 'aktif';
  if v_version is null then
    raise exception 'Proyek belum memiliki RAB aktif';
  end if;

  -- Validasi isi p_items
  select count(*) into v_n from jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text);
  if v_n <> (select count(distinct x.item_key) from jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text)) then
    raise exception 'Terdapat item ganda pada laporan';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text)
              where x.percent is null or x.percent < 0 or x.percent > 100) then
    raise exception 'Persen harus berada di antara 0 dan 100';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text)
              where not exists (select 1 from public.boq_items i where i.version_id = v_version and i.item_key = x.item_key)) then
    raise exception 'Ada item yang tidak termasuk RAB aktif proyek ini';
  end if;

  -- Konflik: laporan minggu ini sudah ada dan sudah berubah sejak draf dimulai
  select * into v_existing from public.progress_reports
   where project_id = p_project_id and tanggal_minggu = p_tanggal_minggu for update;
  v_has := found;
  if v_has and p_expected_updated_at is distinct from v_existing.updated_at then
    raise exception 'KONFLIK: laporan minggu ini sudah diubah sejak draf dimulai. Muat ulang lalu periksa perbedaannya.'
      using errcode = 'PC409';
  end if;

  -- Laporan sebelumnya (dasar penurunan persen dan pewarisan nilai)
  select id into v_prev from public.progress_reports
   where project_id = p_project_id and tanggal_minggu < p_tanggal_minggu
   order by tanggal_minggu desc limit 1;

  -- Persen tidak boleh turun tanpa catatan pada item tersebut
  select string_agg(i.kode, ', ' order by i.urutan) into v_bad
    from jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text)
    join public.boq_items i on i.version_id = v_version and i.item_key = x.item_key
    join public.progress_items pi on pi.report_id = v_prev and pi.item_key = x.item_key
   where x.percent < pi.percent_complete and coalesce(btrim(x.catatan), '') = '';
  if v_bad is not null then
    raise exception 'Persen turun dibanding minggu lalu, catatan wajib diisi untuk item: %', v_bad;
  end if;

  -- Simpan laporan
  if v_has then
    v_report := v_existing.id;
    update public.progress_reports
       set boq_version_id = v_version, catatan = p_catatan, updated_at = now()
     where id = v_report;
    delete from public.progress_items where report_id = v_report;
  else
    insert into public.progress_reports (project_id, tanggal_minggu, boq_version_id, catatan, dibuat_oleh)
    values (p_project_id, p_tanggal_minggu, v_version, p_catatan, auth.uid())
    returning id into v_report;
  end if;

  -- Snapshot lengkap: nilai kiriman, atau warisan minggu lalu, atau 0
  insert into public.progress_items (report_id, item_key, percent_complete, catatan)
  select v_report, i.item_key, coalesce(x.percent, pi.percent_complete, 0), x.catatan
    from public.boq_items i
    left join jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text)
           on x.item_key = i.item_key
    left join public.progress_items pi on pi.report_id = v_prev and pi.item_key = i.item_key
   where i.version_id = v_version;

  -- Nilai yang dilaporkan (snapshot) memakai bobot RAB aktif saat ini
  select coalesce(sum(w.bobot * pi.percent_complete / 100.0), 0) into v_prog
    from public.progress_items pi
    join public.boq_items bi on bi.version_id = v_version and bi.item_key = pi.item_key
    join public.v_boq_item_weights w on w.item_id = bi.id
   where pi.report_id = v_report;

  update public.progress_reports set reported_progress = round(v_prog, 4) where id = v_report;
  -- Proyek yang mulai dilaporkan otomatis berstatus in_progress
  update public.projects set lifecycle_status = 'in_progress'
   where id = p_project_id and lifecycle_status = 'planning';
  -- Hitung ulang alert proyek ini
  perform public.fn_evaluate_alerts(p_project_id);
  return v_report;
end $$;

-- ---------- 7. PEMASANGAN PEMICU DAN IZIN ----------------------------
create trigger trg_projects_sync
  after insert or update of tgl_mulai, target_selesai, tgl_bast, lifecycle_status on public.projects
  for each row execute function public.trg_projects_sync();
create trigger trg_notes_eval
  after insert or update or delete on public.field_notes
  for each row execute function public.trg_eval_alerts();
create trigger trg_activities_eval
  after insert or update or delete on public.activities
  for each row execute function public.trg_eval_alerts();

revoke execute on function public.fn_generate_targets(bigint, boolean) from public, anon;
revoke execute on function public.fn_evaluate_alerts(bigint) from public, anon;
grant  execute on function public.fn_generate_targets(bigint, boolean) to authenticated;
grant  execute on function public.fn_evaluate_alerts(bigint) to authenticated;

revoke all on public.v_project_latest, public.v_project_deviation, public.v_alert_candidates,
              public.v_project_health from anon;

-- Isi awal untuk proyek yang sudah ada
select public.fn_generate_targets(id) from public.projects;
select public.fn_evaluate_alerts();
