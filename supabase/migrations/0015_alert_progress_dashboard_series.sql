-- =====================================================================
-- 0015_alert_progress_dashboard_series.sql  —  Project Controller (Tonggak 4B, penyempurnaan)
-- 1) Alert "Melewati target selesai" dan "Mendekati deadline": bila proyek belum punya laporan progres, dipakai progres
--    sistem lama (progres_legacy) sebagai cadangan, dan pesan diberi keterangan "(data sistem lama)". Sebelumnya dianggap 0%.
--    Angka di pesan kini berkoma (79,5) dan bulan berbahasa Indonesia.
-- 2) Kurva S portofolio: target mingguan memakai aturan yang sama dengan kartu KPI (sebelum mulai 0%, sesudah berakhir 100%),
--    sehingga titik minggu berjalan sama dengan kartu "Target progres". Sebelumnya proyek yang jadwalnya sudah berakhir
--    atau belum mulai tidak diikutkan, membuat ujung grafik lebih rendah dari KPI.
-- Prasyarat: 0001-0014 sudah berhasil dijalankan.
-- =====================================================================

-- Pembantu pemformatan (bahasa Indonesia)
create or replace function public.fmt1(p numeric) returns text
language sql immutable as $$ select replace(round(p, 1)::text, '.', ',') $$;

create or replace function public.tgl_id(p date) returns text
language sql immutable as $$
  select extract(day from p)::int || ' ' || (array['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'])[extract(month from p)::int] || ' ' || extract(year from p)::int
$$;

create or replace view public.v_alert_candidates with (security_invoker = true) as
WITH proj AS (
         SELECT * FROM public.projects
          WHERE lifecycle_status = ANY (ARRAY['planning'::public.lifecycle_status, 'in_progress'::public.lifecycle_status])
), rules AS (
         SELECT alert_rules.id,
            alert_rules.kode,
            alert_rules.nama,
            alert_rules.deskripsi,
            alert_rules.level,
            alert_rules.parameter,
            alert_rules.is_active
           FROM alert_rules
          WHERE alert_rules.is_active
        ), latest AS (
         SELECT v_project_latest.report_id,
            v_project_latest.project_id,
            v_project_latest.tanggal_minggu,
            v_project_latest.aktual_kumulatif,
            v_project_latest.reported_progress,
            v_project_latest.target_kumulatif,
            v_project_latest.deviasi,
            v_project_latest.kenaikan_mingguan
           FROM v_project_latest
        )
 SELECT p.id AS project_id,
    r.id AS rule_id,
        CASE
            WHEN l.deviasi <= ((r.parameter ->> 'critical'::text)::numeric) THEN 'critical'::text
            ELSE 'warning'::text
        END::alert_level AS level,
    format('Progres aktual %s%% di bawah target %s%% (deviasi %s poin)'::text, public.fmt1(l.aktual_kumulatif), public.fmt1(l.target_kumulatif), public.fmt1(l.deviasi)) AS pesan,
    NULL::bigint AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'DEVIASI_NEGATIF'::text
     JOIN latest l ON l.project_id = p.id
  WHERE l.deviasi IS NOT NULL AND l.deviasi <= ((r.parameter ->> 'warning'::text)::numeric)
UNION ALL
 SELECT p.id AS project_id,
    r.id AS rule_id,
    r.level,
    format('Progres tidak meningkat selama %s laporan terakhir (aktual %s%%)'::text, r.parameter ->> 'minggu'::text, public.fmt1(l.aktual_kumulatif)) AS pesan,
    NULL::bigint AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'PROGRES_STAGNAN'::text
     JOIN latest l ON l.project_id = p.id
  WHERE l.aktual_kumulatif < 100::numeric AND (( SELECT count(*) FILTER (WHERE x.kenaikan_mingguan <= 0::numeric) AS count
           FROM ( SELECT d.kenaikan_mingguan
                   FROM v_project_deviation d
                  WHERE d.project_id = p.id
                  ORDER BY d.tanggal_minggu DESC
                 LIMIT ((r.parameter ->> 'minggu'::text)::integer)) x)) = ((r.parameter ->> 'minggu'::text)::integer)
UNION ALL
 SELECT p.id AS project_id,
    r.id AS rule_id,
    r.level,
    format('Melewati target selesai (%s) selama %s hari; progres %s%%%s'::text, public.tgl_id(p.target_selesai), CURRENT_DATE - p.target_selesai, public.fmt1(COALESCE(l.aktual_kumulatif, p.progres_legacy, 0::numeric)), CASE WHEN l.aktual_kumulatif IS NULL AND p.progres_legacy IS NOT NULL THEN ' (data sistem lama)' ELSE '' END) AS pesan,
    NULL::bigint AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'LEWAT_TARGET_SELESAI'::text
     LEFT JOIN latest l ON l.project_id = p.id
  WHERE CURRENT_DATE > p.target_selesai AND COALESCE(l.aktual_kumulatif, p.progres_legacy, 0::numeric) < 100::numeric
UNION ALL
 SELECT p.id AS project_id,
    r.id AS rule_id,
    r.level,
    format('Sisa %s hari menuju target selesai, progres baru %s%% (batas %s%%)%s'::text, p.target_selesai - CURRENT_DATE, public.fmt1(COALESCE(l.aktual_kumulatif, p.progres_legacy, 0::numeric)), r.parameter ->> 'progres_min'::text, CASE WHEN l.aktual_kumulatif IS NULL AND p.progres_legacy IS NOT NULL THEN ' (data sistem lama)' ELSE '' END) AS pesan,
    NULL::bigint AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'MENDEKATI_DEADLINE'::text
     LEFT JOIN latest l ON l.project_id = p.id
  WHERE CURRENT_DATE >= (p.target_selesai - ((r.parameter ->> 'hari'::text)::integer)) AND CURRENT_DATE <= p.target_selesai AND COALESCE(l.aktual_kumulatif, p.progres_legacy, 0::numeric) < ((r.parameter ->> 'progres_min'::text)::numeric)
UNION ALL
 SELECT p.id AS project_id,
    r.id AS rule_id,
        CASE
            WHEN c.jumlah >= ((r.parameter ->> 'critical_jumlah'::text)::integer) THEN 'critical'::text
            ELSE r.level::text
        END::alert_level AS level,
    format('%s aktivitas jadwal terlambat'::text, c.jumlah) AS pesan,
    NULL::bigint AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'AKTIVITAS_TERLAMBAT'::text
     JOIN LATERAL ( SELECT count(*) AS jumlah
           FROM v_activity_status a
          WHERE a.project_id = p.id AND a.status = 'terlambat'::text) c ON c.jumlah > 0
UNION ALL
 SELECT p.id AS project_id,
    r.id AS rule_id,
    r.level,
    format('Kendala prioritas tinggi: %s'::text, n.judul) AS pesan,
    n.id AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'KENDALA_TINGGI_TERBUKA'::text
     JOIN field_notes n ON n.project_id = p.id
  WHERE n.jenis = 'kendala'::note_kind AND n.prioritas = 'tinggi'::note_priority AND n.status <> 'selesai'::note_status;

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
tr as materialized (
  -- rentang jadwal tiap proyek (seluruhnya, bukan hanya jendela grafik)
  select t.project_id, min(t.tanggal_minggu) as mn, max(t.tanggal_minggu) as mx
    from public.progress_targets t where t.project_id in (select id from proj) group by t.project_id
),
per as (
  -- Target mingguan memakai aturan yang sama dengan KPI: sebelum jadwal dimulai = 0%, sesudah jadwal berakhir = 100%.
  -- Proyek tanpa jadwal sama sekali tidak ikut. Aktual: laporan terakhir pada atau sebelum minggu itu (carry-forward).
  select w.w, p.id, p.nilai_kontrak,
         case when tr.project_id is null then null
              else coalesce(t.target_kumulatif, case when w.w > tr.mx then 100::numeric when w.w < tr.mn then 0::numeric end) end as target,
         (select a.v from (select (array_agg(r.aktual_kumulatif order by r.tanggal_minggu desc))[1] as v
                             from rep r where r.project_id = p.id and r.tanggal_minggu <= w.w) a) as aktual
    from weeks w cross join proj p
    left join tr on tr.project_id = p.id
    left join tgt t on t.project_id = p.id and t.tanggal_minggu = w.w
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

-- Perbarui pesan alert yang masih aktif dengan rumusan baru.
select public.fn_evaluate_alerts();
