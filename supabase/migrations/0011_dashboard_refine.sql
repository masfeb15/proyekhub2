-- =====================================================================
-- 0011_dashboard_refine.sql  —  Project Controller (Tonggak 4A, penyempurnaan)
-- 1) perlu_dilengkapi kini selaras dengan pembuat target: proyek "lengkap" bila punya tgl_mulai DAN
--    (tgl_bast atau target_selesai). Sebelumnya hanya target_selesai yang dihitung, sehingga proyek
--    yang tanggal akhirnya berasal dari BAST salah ditandai belum bertanggal.
-- 2) fn_dashboard: target progres memakai target minggu berjalan (sejalan dengan grafik); proyek yang
--    belum pernah dilaporkan dan tanpa alert tidak lagi dihitung "On Track" melainkan "belum dilaporkan".
-- Prasyarat: 0001-0010 sudah berhasil dijalankan.
-- =====================================================================

create or replace view public.v_projects_list with (security_invoker = true) as
SELECT p.id,
    p.kode,
    p.kode_sementara,
    p.nama,
    p.nama_pekerjaan,
    p.kode_spi,
    p.tahun_kontrak,
    p.lifecycle_status,
    p.retensi_status,
    p.kategori_usaha,
    p.region_id,
    r.nama AS wilayah,
    p.area_id,
    a.nama AS area,
    p.type_id,
    t.nama AS jenis,
    p.pm_id,
    m.nama AS pic_teknik,
    p.tgl_mulai,
    p.target_selesai,
    p.tgl_bast,
    p.nilai_kontrak,
    p.progres_legacy,
    l.aktual_kumulatif AS aktual,
    l.target_kumulatif AS target,
    l.deviasi,
    l.tanggal_minggu AS minggu_laporan,
    h.health_status,
    COALESCE(h.alert_aktif, 0::bigint) AS alert_aktif,
    (p.lifecycle_status = ANY (ARRAY['planning'::lifecycle_status, 'in_progress'::lifecycle_status])) AND (p.tgl_mulai IS NULL OR COALESCE(p.tgl_bast, p.target_selesai) IS NULL) AS perlu_dilengkapi
   FROM projects p
     LEFT JOIN regions r ON r.id = p.region_id
     LEFT JOIN areas a ON a.id = p.area_id
     LEFT JOIN project_types t ON t.id = p.type_id
     LEFT JOIN project_managers m ON m.id = p.pm_id
     LEFT JOIN v_project_latest l ON l.project_id = p.id
     LEFT JOIN v_project_health h ON h.project_id = p.id;

-- Dashboard eksekutif (penyempurnaan). Perubahan dari 0010:
--  * Target progres = target MINGGU BERJALAN (berbobot nilai kontrak) untuk semua proyek yang punya target, sehingga KPI sejalan dengan grafik.
--  * Deviasi portofolio = aktual terbaru dikurangi target minggu berjalan, pada proyek yang punya KEDUANANYA.
--  * "On Track" hanya proyek yang sudah dilaporkan; yang belum dilaporkan dan tanpa alert dihitung terpisah ("belum_lapor").
create or replace function public.fn_dashboard(
  p_region bigint default null, p_area bigint default null, p_pm bigint default null, p_type bigint default null,
  p_tahun integer default null, p_status text default 'aktif', p_weeks integer default 26, p_limit integer default 10
) returns jsonb
language sql stable set search_path = public set jit = off as $$
with allp as materialized (
  select * from public.fn_dash_projects(p_region, p_area, p_pm, p_type, p_tahun, 'semua')
),
s as materialized (
  select * from allp v
   where case coalesce(p_status, 'aktif')
           when 'aktif'   then v.lifecycle_status in ('planning', 'in_progress')
           when 'semua'   then true
           when 'retensi' then v.retensi_status is not null
           else v.lifecycle_status::text = p_status
         end
),
tk as materialized (
  select x.id,
         coalesce(
           (select t.target_kumulatif from public.progress_targets t where t.project_id = x.id and t.tanggal_minggu = date_trunc('week', current_date)::date),
           case when date_trunc('week', current_date)::date > (select max(t3.tanggal_minggu) from public.progress_targets t3 where t3.project_id = x.id)
                then 100::numeric else 0::numeric end) as target_kini
    from s x
   where exists (select 1 from public.progress_targets t where t.project_id = x.id)
),
sj as materialized (
  select s.*, tk.target_kini from s left join tk on tk.id = s.id
),
agg as (
  select
    count(*) as jumlah,
    count(*) filter (where lifecycle_status in ('planning', 'in_progress')) as aktif,
    coalesce(sum(nilai_kontrak), 0) as nilai_kontrak,
    count(*) filter (where health_status = 'on_track' and aktual is not null) as on_track,
    count(*) filter (where health_status = 'on_track' and aktual is null) as belum_lapor,
    count(*) filter (where health_status = 'warning')  as warning,
    count(*) filter (where health_status = 'critical') as critical,
    count(*) filter (where aktual is not null) as berlaporan,
    count(*) filter (where target_kini is not null) as bertarget,
    count(*) filter (where perlu_dilengkapi) as perlu_dilengkapi,
    (sum(nilai_kontrak * aktual) filter (where aktual is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and nilai_kontrak > 0), 0)) as progres_aktual,
    (sum(nilai_kontrak * target_kini) filter (where target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where target_kini is not null and nilai_kontrak > 0), 0)) as progres_target,
    (sum(nilai_kontrak * (aktual - target_kini)) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0), 0)) as deviasi,
    coalesce(sum(nilai_kontrak * aktual / 100) filter (where aktual is not null), 0) as nilai_terealisasi
  from sj
),
weeks as (
  select generate_series(
           date_trunc('week', current_date)::date - 7 * (least(greatest(coalesce(p_weeks, 26), 1), 104) - 1),
           date_trunc('week', current_date)::date, interval '7 days')::date as w
),
proj as (
  select x.id, x.nilai_kontrak from s x
   where x.nilai_kontrak > 0
     and (exists (select 1 from public.progress_targets t where t.project_id = x.id)
          or exists (select 1 from public.progress_reports r where r.project_id = x.id))
),
rep as materialized (
  select pp.project_id, pp.tanggal_minggu, pp.aktual_kumulatif
    from public.v_project_progress pp where pp.project_id in (select id from proj)
),
tgt as materialized (
  select t.project_id, t.tanggal_minggu, t.target_kumulatif
    from public.progress_targets t
   where t.project_id in (select id from proj) and t.tanggal_minggu >= (select min(w) from weeks)
),
per as (
  select w.w, p.nilai_kontrak,
         (select t.target_kumulatif from tgt t where t.project_id = p.id and t.tanggal_minggu = w.w) as target,
         (select r.aktual_kumulatif from rep r where r.project_id = p.id and r.tanggal_minggu <= w.w
           order by r.tanggal_minggu desc limit 1) as aktual
    from weeks w cross join proj p
),
series as (
  select w,
         sum(nilai_kontrak * target) filter (where target is not null) / nullif(sum(nilai_kontrak) filter (where target is not null), 0) as target,
         sum(nilai_kontrak * aktual) filter (where aktual is not null) / nullif(sum(nilai_kontrak) filter (where aktual is not null), 0) as aktual,
         count(*) filter (where target is not null) as n_target,
         count(*) filter (where aktual is not null) as n_aktual
    from per group by w
),
grp as (
  select 'wilayah'::text as dim, coalesce(wilayah, '(tanpa wilayah)') as grup, count(*) as n, coalesce(sum(nilai_kontrak), 0) as nilai,
         (sum(nilai_kontrak * aktual) filter (where aktual is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and nilai_kontrak > 0), 0)) as aktual, (sum(nilai_kontrak * target_kini) filter (where target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where target_kini is not null and nilai_kontrak > 0), 0)) as target, (sum(nilai_kontrak * (aktual - target_kini)) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0), 0)) as deviasi,
         count(*) filter (where health_status = 'critical') as critical, count(*) filter (where health_status = 'warning') as warning,
         count(*) filter (where health_status = 'on_track' and aktual is null) as belum_lapor,
         count(*) filter (where aktual is not null) as berlaporan
    from sj group by 2
  union all
  select 'area'::text as dim, coalesce(area, '(tanpa area)') as grup, count(*) as n, coalesce(sum(nilai_kontrak), 0) as nilai,
         (sum(nilai_kontrak * aktual) filter (where aktual is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and nilai_kontrak > 0), 0)) as aktual, (sum(nilai_kontrak * target_kini) filter (where target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where target_kini is not null and nilai_kontrak > 0), 0)) as target, (sum(nilai_kontrak * (aktual - target_kini)) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0), 0)) as deviasi,
         count(*) filter (where health_status = 'critical') as critical, count(*) filter (where health_status = 'warning') as warning,
         count(*) filter (where health_status = 'on_track' and aktual is null) as belum_lapor,
         count(*) filter (where aktual is not null) as berlaporan
    from sj group by 2
  union all
  select 'jenis'::text as dim, coalesce(jenis, '(tanpa jenis)') as grup, count(*) as n, coalesce(sum(nilai_kontrak), 0) as nilai,
         (sum(nilai_kontrak * aktual) filter (where aktual is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and nilai_kontrak > 0), 0)) as aktual, (sum(nilai_kontrak * target_kini) filter (where target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where target_kini is not null and nilai_kontrak > 0), 0)) as target, (sum(nilai_kontrak * (aktual - target_kini)) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0), 0)) as deviasi,
         count(*) filter (where health_status = 'critical') as critical, count(*) filter (where health_status = 'warning') as warning,
         count(*) filter (where health_status = 'on_track' and aktual is null) as belum_lapor,
         count(*) filter (where aktual is not null) as berlaporan
    from sj group by 2
  union all
  select 'pm'::text as dim, coalesce(pic_teknik, '(tanpa PM)') as grup, count(*) as n, coalesce(sum(nilai_kontrak), 0) as nilai,
         (sum(nilai_kontrak * aktual) filter (where aktual is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and nilai_kontrak > 0), 0)) as aktual, (sum(nilai_kontrak * target_kini) filter (where target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where target_kini is not null and nilai_kontrak > 0), 0)) as target, (sum(nilai_kontrak * (aktual - target_kini)) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0), 0)) as deviasi,
         count(*) filter (where health_status = 'critical') as critical, count(*) filter (where health_status = 'warning') as warning,
         count(*) filter (where health_status = 'on_track' and aktual is null) as belum_lapor,
         count(*) filter (where aktual is not null) as berlaporan
    from sj group by 2
),
aksi as (
  select * from s where health_status = 'critical' order by deviasi asc nulls last, id limit greatest(coalesce(p_limit, 10), 1)
)
select jsonb_build_object(
  'kpi', (select to_jsonb(agg) || jsonb_build_object('selesai', (select count(*) from allp where lifecycle_status = 'completed'),
            'kendala_terbuka', (select count(*) from public.v_open_issues i where i.project_id in (select id from s))) from agg),
  'series', coalesce((select jsonb_agg(jsonb_build_object('minggu', w, 'target', round(target::numeric, 4), 'aktual', round(aktual::numeric, 4),
                                                         'n_target', n_target, 'n_aktual', n_aktual) order by w) from series), '[]'::jsonb),
  'grup', jsonb_build_object(
     'wilayah', coalesce((select jsonb_agg(to_jsonb(x) - 'dim' order by x.nilai desc) from (select * from grp where dim = 'wilayah' order by nilai desc limit 20) x), '[]'::jsonb),
     'area',    coalesce((select jsonb_agg(to_jsonb(x) - 'dim' order by x.nilai desc) from (select * from grp where dim = 'area' order by nilai desc limit 20) x), '[]'::jsonb),
     'jenis',   coalesce((select jsonb_agg(to_jsonb(x) - 'dim' order by x.nilai desc) from (select * from grp where dim = 'jenis' order by nilai desc limit 20) x), '[]'::jsonb),
     'pm',      coalesce((select jsonb_agg(to_jsonb(x) - 'dim' order by x.critical desc, x.nilai desc) from (select * from grp where dim = 'pm' order by critical desc, nilai desc limit 15) x), '[]'::jsonb)),
  'ranking_progres', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kode', kode, 'nama', nama, 'wilayah', wilayah, 'pic_teknik', pic_teknik,
        'aktual', aktual, 'target', target, 'deviasi', deviasi) order by aktual desc, id)
        from (select * from s where aktual is not null order by aktual desc, id limit greatest(coalesce(p_limit, 10), 1)) r), '[]'::jsonb),
  'ranking_deviasi', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kode', kode, 'nama', nama, 'wilayah', wilayah, 'pic_teknik', pic_teknik,
        'aktual', aktual, 'target', target, 'deviasi', deviasi) order by deviasi asc, id)
        from (select * from s where deviasi is not null order by deviasi asc, id limit greatest(coalesce(p_limit, 10), 1)) r), '[]'::jsonb),
  'aksi', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kode', a.kode, 'nama', a.nama, 'wilayah', a.wilayah, 'pic_teknik', a.pic_teknik,
        'aktual', a.aktual, 'target', a.target, 'deviasi', a.deviasi,
        'alasan', coalesce((select jsonb_agg(z.pesan) from (select al.pesan from public.alerts al where al.project_id = a.id
                             and al.diselesaikan_pada is null and al.level = 'critical' order by al.dibuat_pada desc limit 3) z), '[]'::jsonb))
        order by a.deviasi asc nulls last, a.id) from aksi a), '[]'::jsonb),
  'komposisi', jsonb_build_object(
     'lifecycle', coalesce((select jsonb_object_agg(lifecycle_status, n) from (select lifecycle_status, count(*) as n from allp group by 1) q), '{}'::jsonb))
);
$$;

revoke execute on function public.fn_dashboard(bigint, bigint, bigint, bigint, integer, text, integer, integer) from public, anon;
grant  execute on function public.fn_dashboard(bigint, bigint, bigint, bigint, integer, text, integer, integer) to authenticated;
