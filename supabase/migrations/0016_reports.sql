-- =====================================================================
-- 0016_reports.sql  —  Project Controller (Tonggak 5A)
-- Fungsi data untuk laporan: daftar proyek lengkap (satu baris per proyek) dan agregat per kelompok tanpa batas jumlah.
-- Aturan angka SAMA dengan fn_dashboard: berbobot nilai kontrak; target = target minggu berjalan
-- (sebelum jadwal mulai 0%, sesudah berakhir 100%); deviasi = aktual terbaru - target minggu berjalan.
-- Prasyarat: 0001-0015 sudah berhasil dijalankan.
-- =====================================================================

-- Satu baris per proyek (jsonb array), memakai himpunan fn_dash_projects (RLS pemanggil berlaku).
create or replace function public.fn_report_projects(
  p_region bigint default null, p_area bigint default null, p_pm bigint default null, p_type bigint default null,
  p_tahun integer default null, p_status text default 'aktif', p_limit integer default 5000
) returns jsonb
language sql stable set search_path = public set jit = off as $$
with s as materialized (
  select * from public.fn_dash_projects(p_region, p_area, p_pm, p_type, p_tahun, p_status)
   order by kode limit greatest(least(coalesce(p_limit, 5000), 20000), 1)
),
tk as materialized (
  select x.id,
         coalesce(
           (select t.target_kumulatif from public.progress_targets t where t.project_id = x.id and t.tanggal_minggu = date_trunc('week', current_date)::date),
           case when exists (select 1 from public.progress_targets t2 where t2.project_id = x.id)
                then case when date_trunc('week', current_date)::date > (select max(t3.tanggal_minggu) from public.progress_targets t3 where t3.project_id = x.id)
                          then 100::numeric else 0::numeric end end) as target_kini
    from s x
),
rab as (
  select v.project_id, tt.total_nilai, tt.total_dengan_ppn, tt.ppn_rate
    from public.boq_versions v join public.v_boq_version_totals tt on tt.version_id = v.id
   where v.status = 'aktif' and v.project_id in (select id from s)
),
cust as (select c.id, c.nama from public.customers c),
mx as (
  select r.project_id, max(r.tanggal_minggu) as tgl_lapor from public.progress_reports r where r.project_id in (select id from s) group by 1
)
select coalesce(jsonb_agg(jsonb_build_object(
  'id', s.id, 'kode', s.kode, 'nama', s.nama, 'nama_pekerjaan', s.nama_pekerjaan, 'wilayah', s.wilayah, 'area', s.area, 'jenis', s.jenis,
  'pic_teknik', s.pic_teknik, 'lifecycle_status', s.lifecycle_status, 'health_status', s.health_status,
  'tahun_kontrak', p.tahun_kontrak, 'customer', cu.nama, 'pic_sales', p.pic_sales, 'korwil_teknik', p.korwil_teknik,
  'nilai_kontrak', s.nilai_kontrak, 'ppn_rate', coalesce(rb.ppn_rate, p.ppn_rate),
  'rab_total', rb.total_nilai, 'rab_total_ppn', rb.total_dengan_ppn,
  'tgl_mulai', s.tgl_mulai, 'target_selesai', s.target_selesai, 'tgl_bast', s.tgl_bast,
  'aktual', s.aktual, 'tgl_laporan', mx.tgl_lapor, 'target_kini', tk.target_kini,
  'deviasi_kini', case when s.aktual is not null and tk.target_kini is not null then s.aktual - tk.target_kini end,
  'target_laporan', s.target, 'deviasi_laporan', s.deviasi, 'progres_legacy', s.progres_legacy,
  'nilai_hpp', p.nilai_hpp, 'tertagih', p.tertagih, 'nilai_retensi', p.nilai_retensi, 'retensi_status', p.retensi_status, 'term_payment', p.term_payment
) order by s.kode), '[]'::jsonb)
from s
join public.projects p on p.id = s.id
left join cust cu on cu.id = p.customer_id
left join tk on tk.id = s.id
left join rab rb on rb.project_id = s.id
left join mx on mx.project_id = s.id;
$$;

-- Agregat per kelompok (wilayah, area, jenis, pm) tanpa batas jumlah, aturan sama dengan fn_dashboard.
create or replace function public.fn_report_groups(
  p_by text,
  p_region bigint default null, p_area bigint default null, p_pm bigint default null, p_type bigint default null,
  p_tahun integer default null, p_status text default 'aktif'
) returns jsonb
language plpgsql stable set search_path = public set jit = off as $$
declare r jsonb;
begin
  if p_by not in ('wilayah', 'area', 'jenis', 'pm') then raise exception 'Pengelompokan tidak dikenal: %', p_by using errcode = 'P0001'; end if;
  with s as materialized (
    select * from public.fn_dash_projects(p_region, p_area, p_pm, p_type, p_tahun, p_status)
  ), tk as materialized (
    select x.id,
           coalesce(
             (select t.target_kumulatif from public.progress_targets t where t.project_id = x.id and t.tanggal_minggu = date_trunc('week', current_date)::date),
             case when exists (select 1 from public.progress_targets t2 where t2.project_id = x.id)
                  then case when date_trunc('week', current_date)::date > (select max(t3.tanggal_minggu) from public.progress_targets t3 where t3.project_id = x.id)
                            then 100::numeric else 0::numeric end end) as target_kini
      from s x
  ), sj as (
    select s.*, tk.target_kini,
           case p_by when 'wilayah' then coalesce(s.wilayah, '(tanpa wilayah)') when 'area' then coalesce(s.area, '(tanpa area)')
                     when 'jenis' then coalesce(s.jenis, '(tanpa jenis)') else coalesce(s.pic_teknik, '(tanpa PM)') end as grup
      from s left join tk on tk.id = s.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'grup', grup, 'n', n, 'nilai', nilai, 'aktual', aktual, 'target', target, 'deviasi', deviasi,
    'critical', critical, 'warning', warning, 'belum_lapor', belum_lapor, 'berlaporan', berlaporan,
    'nilai_terealisasi', terealisasi) order by nilai desc, grup), '[]'::jsonb)
  into r
  from (
    select grup, count(*) as n, coalesce(sum(nilai_kontrak), 0) as nilai,
           round((sum(nilai_kontrak * aktual) filter (where aktual is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where aktual is not null and nilai_kontrak > 0), 0))::numeric, 4) as aktual,
           round((sum(nilai_kontrak * target_kini) filter (where target_kini is not null and nilai_kontrak > 0) / nullif(sum(nilai_kontrak) filter (where target_kini is not null and nilai_kontrak > 0), 0))::numeric, 4) as target,
           round((sum(nilai_kontrak * (aktual - target_kini)) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0)
                  / nullif(sum(nilai_kontrak) filter (where aktual is not null and target_kini is not null and nilai_kontrak > 0), 0))::numeric, 4) as deviasi,
           count(*) filter (where health_status = 'critical') as critical, count(*) filter (where health_status = 'warning') as warning,
           count(*) filter (where health_status = 'on_track' and aktual is null) as belum_lapor, count(*) filter (where aktual is not null) as berlaporan,
           coalesce(sum(nilai_kontrak * aktual / 100) filter (where aktual is not null), 0) as terealisasi
      from sj group by grup
  ) q;
  return r;
end $$;

revoke execute on function public.fn_report_projects(bigint, bigint, bigint, bigint, integer, text, integer) from public, anon;
revoke execute on function public.fn_report_groups(text, bigint, bigint, bigint, bigint, integer, text) from public, anon;
grant  execute on function public.fn_report_projects(bigint, bigint, bigint, bigint, integer, text, integer) to authenticated;
grant  execute on function public.fn_report_groups(text, bigint, bigint, bigint, bigint, integer, text) to authenticated;

-- ---------------------------------------------------------------------
-- Data pendukung laporan periodik (menghindari batas baris per permintaan dan URL panjang)
-- ---------------------------------------------------------------------

-- Laporan progres terakhir tiap proyek pada atau sebelum p_date (satu baris per proyek).
create or replace function public.fn_report_progress_at(p_ids bigint[], p_date date)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('project_id', d.project_id, 'tanggal_minggu', d.tanggal_minggu,
           'aktual', d.aktual_kumulatif, 'target', d.target_kumulatif, 'deviasi', d.deviasi, 'catatan', pr.catatan)), '[]'::jsonb)
    from (select distinct on (project_id) *
            from public.v_project_deviation
           where project_id = any(p_ids) and tanggal_minggu <= p_date
           order by project_id, tanggal_minggu desc) d
    left join public.progress_reports pr on pr.id = d.report_id;
$$;

-- Hitungan kegiatan dalam satu rentang tanggal (untuk laporan bulanan).
create or replace function public.fn_report_month(p_ids bigint[], p_start date, p_end date)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('project_id', pid, 'laporan', n_lap, 'milestone', n_ms, 'kendala', n_k, 'aktivitas_selesai', n_a)), '[]'::jsonb)
    from (select p as pid,
            (select count(*) from public.progress_reports r where r.project_id = p and r.tanggal_minggu between p_start and p_end) as n_lap,
            (select count(*) from public.milestones m where m.project_id = p and m.tgl_tercapai between p_start and p_end) as n_ms,
            (select count(*) from public.field_notes f where f.project_id = p and f.jenis = 'kendala' and f.tanggal between p_start and p_end) as n_k,
            (select count(*) from public.activities a where a.project_id = p and a.aktual_selesai between p_start and p_end) as n_a
            from unnest(p_ids) p) q;
$$;

-- Isi laporan harian: catatan, aktivitas yang rencananya mencakup tanggal itu (belum selesai), dan jumlah foto (hari kalender WIB).
create or replace function public.fn_report_day(p_ids bigint[], p_date date)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'notes', (select coalesce(jsonb_agg(jsonb_build_object('project_id', f.project_id, 'jenis', f.jenis, 'judul', f.judul, 'isi', f.isi,
                'prioritas', f.prioritas, 'status', f.status) order by f.project_id, f.id), '[]'::jsonb)
                from public.field_notes f where f.tanggal = p_date and f.project_id = any(p_ids)),
    'activities', (select coalesce(jsonb_agg(jsonb_build_object('project_id', a.project_id, 'nama', a.nama, 'rencana_mulai', a.rencana_mulai,
                'rencana_selesai', a.rencana_selesai, 'persen', a.persen_selesai, 'persen_rencana', a.persen_rencana, 'status', a.status)
                order by a.project_id, a.urutan, a.id), '[]'::jsonb)
                from public.v_activity_status a
               where a.project_id = any(p_ids) and a.rencana_mulai <= p_date and a.rencana_selesai >= p_date and a.status <> 'selesai'),
    'foto', (select coalesce(jsonb_agg(jsonb_build_object('project_id', x.project_id, 'n', x.n)), '[]'::jsonb)
               from (select t.project_id, count(*) as n from public.attachments t
                      where t.project_id = any(p_ids)
                        and t.created_at >= (p_date::timestamp at time zone 'Asia/Jakarta')
                        and t.created_at <  ((p_date + 1)::timestamp at time zone 'Asia/Jakarta')
                      group by t.project_id) x));
$$;

-- Aktivitas terlambat / berpotensi terlambat dan milestone terlambat (laporan keterlambatan).
create or replace function public.fn_report_delay(p_ids bigint[])
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'activities', (select coalesce(jsonb_agg(jsonb_build_object('project_id', a.project_id, 'nama', a.nama, 'rencana_mulai', a.rencana_mulai,
                'rencana_selesai', a.rencana_selesai, 'persen', a.persen_selesai, 'persen_rencana', a.persen_rencana, 'status', a.status)
                order by a.project_id, a.rencana_selesai, a.id), '[]'::jsonb)
                from public.v_activity_status a where a.project_id = any(p_ids) and a.status in ('terlambat', 'berpotensi_terlambat')),
    'milestones', (select coalesce(jsonb_agg(jsonb_build_object('project_id', m.project_id, 'nama', m.nama, 'tanggal', m.tanggal)
                order by m.project_id, m.tanggal, m.id), '[]'::jsonb)
                from public.v_milestone_status m where m.project_id = any(p_ids) and m.status = 'terlambat'));
$$;

revoke execute on function public.fn_report_progress_at(bigint[], date) from public, anon;
revoke execute on function public.fn_report_month(bigint[], date, date) from public, anon;
revoke execute on function public.fn_report_day(bigint[], date) from public, anon;
revoke execute on function public.fn_report_delay(bigint[]) from public, anon;
grant  execute on function public.fn_report_progress_at(bigint[], date) to authenticated;
grant  execute on function public.fn_report_month(bigint[], date, date) to authenticated;
grant  execute on function public.fn_report_day(bigint[], date) to authenticated;
grant  execute on function public.fn_report_delay(bigint[]) to authenticated;
