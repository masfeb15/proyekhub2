-- =====================================================================
-- 0007_project_data.sql  —  Project Controller (Tonggak 2A)
-- Isi: tanggal proyek boleh kosong, master Area, kolom tambahan dari database lama,
--      riwayat progres lama (tingkat proyek), fungsi impor massal, dan view daftar proyek.
-- Prasyarat: 0001-0006 sudah berhasil dijalankan.
-- =====================================================================

-- ---------- 1. TANGGAL PROYEK BOLEH KOSONG ---------------------------
-- Proyek hasil migrasi (mis. yang sudah selesai) tidak punya tanggal mulai/target selesai.
-- Target otomatis, alert tenggat, dan Kurva S baru aktif setelah tanggalnya dilengkapi.
alter table public.projects alter column tgl_mulai drop not null;
alter table public.projects alter column target_selesai drop not null;
alter table public.projects drop constraint chk_projects_target;
alter table public.projects add constraint chk_projects_target
  check (tgl_mulai is null or target_selesai is null or target_selesai >= tgl_mulai);

-- ---------- 2. MASTER AREA -------------------------------------------
-- Area adalah sub-wilayah (mis. JATENG 1). Nama area yang sama bisa ada di wilayah berbeda.
create table public.areas (
  id          bigint generated always as identity primary key,
  region_id   bigint not null references public.regions (id),
  nama        text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint uq_area unique (region_id, nama)
);
create trigger aud_areas after insert or update or delete on public.areas
  for each row execute function public.log_audit();
alter table public.areas enable row level security;
create policy areas_select on public.areas for select to authenticated using (public.app_is_active());
create policy areas_insert on public.areas for insert to authenticated with check (public.app_can_write());
create policy areas_update on public.areas for update to authenticated
  using (public.app_can_write()) with check (public.app_can_write());
create policy areas_delete on public.areas for delete to authenticated using (public.app_is_admin());
revoke all on public.areas from anon;

-- ---------- 3. KOLOM TAMBAHAN PADA PROYEK ----------------------------
create sequence public.seq_kode_sementara;

alter table public.projects
  add column area_id          bigint references public.areas (id),
  add column nama_pekerjaan   text,                          -- sub-pekerjaan / paket (kolom "Pekerjaan")
  add column pic_sales        text,
  add column korwil_teknik    text,                          -- keterangan saja
  add column kategori_usaha   text,                          -- PROYEK / ALKES / MOT (database lama)
  add column tahun_kontrak    integer check (tahun_kontrak between 2000 and 2100),
  add column retensi_status   text check (retensi_status in ('berjalan', 'selesai')),
  add column progres_legacy   numeric(5, 2) check (progres_legacy between 0 and 100),  -- progres tingkat proyek dari sistem lama
  add column nilai_hpp        numeric(18, 2),                -- informasi keuangan (baca-saja untuk saat ini)
  add column tertagih         numeric(18, 2),
  add column nilai_retensi    numeric(18, 2),
  add column term_payment     text,
  add column kode_sementara   boolean not null default false,  -- true bila kode dibuat otomatis (TBD-xxxx)
  add column import_key       text unique;                   -- kunci pencocokan saat impor ulang
create index idx_projects_area  on public.projects (area_id);
create index idx_projects_tahun on public.projects (tahun_kontrak);

-- ---------- 4. RIWAYAT PROGRES LAMA (tingkat proyek) -----------------
create table public.legacy_progress_logs (
  id           bigint generated always as identity primary key,
  project_id   bigint not null references public.projects (id) on delete cascade,
  tanggal      date,
  pct_sebelum  numeric(7, 2),
  pct_baru     numeric(7, 2),
  tagihan      numeric(18, 2),
  retensi      numeric(18, 2),
  no_invoice   text,
  keterangan   text,
  import_key   text unique
);
create index idx_legacy_logs_project on public.legacy_progress_logs (project_id, tanggal);
alter table public.legacy_progress_logs enable row level security;
-- Baca: pengguna aktif. Tulis: hanya lewat fungsi impor; hapus: admin.
create policy legacy_logs_select on public.legacy_progress_logs for select to authenticated using (public.app_is_active());
create policy legacy_logs_delete on public.legacy_progress_logs for delete to authenticated using (public.app_is_admin());
revoke all on public.legacy_progress_logs from anon;

-- ---------- 5. PEMICU PROYEK: LEWATI SAAT IMPOR MASSAL ---------------
create or replace function public.trg_projects_sync()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('app.bulk_import', true), '') = 'on' then
    return null;                       -- impor massal: target dan alert dihitung sekali di akhir
  end if;
  if tg_op = 'INSERT'
     or new.tgl_mulai is distinct from old.tgl_mulai
     or new.target_selesai is distinct from old.target_selesai
     or new.tgl_bast is distinct from old.tgl_bast then
    perform public.fn_generate_targets(new.id);
  end if;
  perform public.fn_evaluate_alerts(new.id);
  return null;
end $$;

-- ---------- 6. FUNGSI IMPOR MASSAL -----------------------------------
create or replace function public._master_id(p_table text, p_nama text)
returns bigint language plpgsql as $$
declare v_id bigint;
begin
  p_nama := nullif(btrim(p_nama), '');
  if p_nama is null then return null; end if;
  execute format('insert into public.%I (nama) values ($1) on conflict (nama) do update set nama = excluded.nama returning id', p_table)
    into v_id using p_nama;
  return v_id;
end $$;

-- p_rows: larik JSON. Kunci: import_key, kode, nama, nama_pekerjaan, kode_spi, tahun_kontrak, wilayah, area,
--   jenis, kategori_usaha, status_legacy, progres_legacy, tgl_mulai, target_selesai, tgl_bast, nilai_kontrak,
--   nilai_hpp, tertagih, nilai_retensi, term_payment, pic_teknik, pic_sales, korwil_teknik.
-- Baris dengan import_key yang sudah ada dilewati, atau diperbarui bila p_update = true.
create or replace function public.fn_import_projects(p_rows jsonb, p_update boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r          jsonb;
  v_region   bigint;
  v_area     bigint;
  v_type     bigint;
  v_pm       bigint;
  v_life     public.lifecycle_status;
  v_ret      text;
  v_kode     text;
  v_sementara boolean;
  v_n        integer;
  v_ins      integer := 0;
  v_upd      integer := 0;
  v_skip     integer := 0;
  v_errors   jsonb := '[]'::jsonb;
begin
  if auth.uid() is not null and not public.app_is_admin() then
    raise exception 'Hanya admin yang dapat mengimpor data proyek' using errcode = '42501';
  end if;
  perform set_config('app.bulk_import', 'on', true);

  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    begin
      v_region := public._master_id('regions', r ->> 'wilayah');
      v_type   := public._master_id('project_types', r ->> 'jenis');
      v_pm     := public._master_id('project_managers', r ->> 'pic_teknik');
      v_area   := null;
      if nullif(btrim(r ->> 'area'), '') is not null and v_region is not null then
        insert into public.areas (region_id, nama) values (v_region, btrim(r ->> 'area'))
        on conflict (region_id, nama) do update set nama = excluded.nama returning id into v_area;
      end if;

      v_life := case upper(coalesce(r ->> 'status_legacy', ''))
                  when 'PROGRESS' then 'in_progress'
                  when 'BATAL' then 'cancelled'
                  when 'FINISH' then 'completed'
                  when 'FINISH RETENSI' then 'completed'
                  when 'RETENSI' then 'completed'
                  else 'planning' end::public.lifecycle_status;
      v_ret := case upper(coalesce(r ->> 'status_legacy', ''))
                 when 'RETENSI' then 'berjalan'
                 when 'FINISH RETENSI' then 'selesai'
                 else null end;

      v_sementara := nullif(btrim(r ->> 'kode'), '') is null;
      v_kode := coalesce(nullif(btrim(r ->> 'kode'), ''), 'TBD-' || lpad(nextval('public.seq_kode_sementara')::text, 4, '0'));

      insert into public.projects (
        kode, kode_sementara, import_key, nama, nama_pekerjaan, kode_spi, tahun_kontrak, region_id, area_id, type_id, pm_id,
        pic_sales, korwil_teknik, kategori_usaha, lifecycle_status, retensi_status, progres_legacy,
        tgl_mulai, target_selesai, tgl_bast, nilai_kontrak, nilai_hpp, tertagih, nilai_retensi, term_payment)
      values (
        v_kode, v_sementara, r ->> 'import_key', btrim(r ->> 'nama'), nullif(btrim(r ->> 'nama_pekerjaan'), ''),
        nullif(btrim(r ->> 'kode_spi'), ''), nullif(r ->> 'tahun_kontrak', '')::integer, v_region, v_area, v_type, v_pm,
        nullif(btrim(r ->> 'pic_sales'), ''), nullif(btrim(r ->> 'korwil_teknik'), ''), nullif(btrim(r ->> 'kategori_usaha'), ''),
        v_life, v_ret, nullif(r ->> 'progres_legacy', '')::numeric,
        nullif(r ->> 'tgl_mulai', '')::date, nullif(r ->> 'target_selesai', '')::date, nullif(r ->> 'tgl_bast', '')::date,
        coalesce(nullif(r ->> 'nilai_kontrak', '')::numeric, 0), nullif(r ->> 'nilai_hpp', '')::numeric,
        nullif(r ->> 'tertagih', '')::numeric, nullif(r ->> 'nilai_retensi', '')::numeric, nullif(btrim(r ->> 'term_payment'), ''))
      on conflict (import_key) do nothing;
      get diagnostics v_n = row_count;

      if v_n = 1 then
        v_ins := v_ins + 1;
      elsif p_update then
        update public.projects set
          nama = btrim(r ->> 'nama'), nama_pekerjaan = nullif(btrim(r ->> 'nama_pekerjaan'), ''),
          kode_spi = nullif(btrim(r ->> 'kode_spi'), ''), tahun_kontrak = nullif(r ->> 'tahun_kontrak', '')::integer,
          region_id = v_region, area_id = v_area, type_id = v_type, pm_id = v_pm,
          pic_sales = nullif(btrim(r ->> 'pic_sales'), ''), korwil_teknik = nullif(btrim(r ->> 'korwil_teknik'), ''),
          kategori_usaha = nullif(btrim(r ->> 'kategori_usaha'), ''), lifecycle_status = v_life, retensi_status = v_ret,
          progres_legacy = nullif(r ->> 'progres_legacy', '')::numeric,
          tgl_mulai = coalesce(nullif(r ->> 'tgl_mulai', '')::date, tgl_mulai),
          target_selesai = coalesce(nullif(r ->> 'target_selesai', '')::date, target_selesai),
          tgl_bast = nullif(r ->> 'tgl_bast', '')::date,
          nilai_kontrak = coalesce(nullif(r ->> 'nilai_kontrak', '')::numeric, 0),
          nilai_hpp = nullif(r ->> 'nilai_hpp', '')::numeric, tertagih = nullif(r ->> 'tertagih', '')::numeric,
          nilai_retensi = nullif(r ->> 'nilai_retensi', '')::numeric, term_payment = nullif(btrim(r ->> 'term_payment'), '')
        where import_key = r ->> 'import_key';
        v_upd := v_upd + 1;
      else
        v_skip := v_skip + 1;
      end if;
    exception when others then
      v_errors := v_errors || jsonb_build_object('kode', r ->> 'kode', 'import_key', r ->> 'import_key', 'pesan', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('dimasukkan', v_ins, 'diperbarui', v_upd, 'dilewati', v_skip, 'galat', v_errors);
end $$;

-- Dipanggil sekali setelah semua kelompok impor selesai: membuat target dan menghitung alert.
create or replace function public.fn_finalize_import()
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p        record;
  v_target integer := 0;
  v_alert  integer;
begin
  if auth.uid() is not null and not public.app_is_admin() then
    raise exception 'Hanya admin yang dapat menyelesaikan impor' using errcode = '42501';
  end if;
  perform set_config('app.bulk_import', 'off', true);
  for p in select id from public.projects
            where lifecycle_status in ('planning', 'in_progress') and tgl_mulai is not null
              and (target_selesai is not null or tgl_bast is not null) loop
    perform public.fn_generate_targets(p.id);
    v_target := v_target + 1;
  end loop;
  v_alert := public.fn_evaluate_alerts();
  return jsonb_build_object('target_dibuat_untuk_proyek', v_target, 'alert_baru', v_alert);
end $$;

-- p_rows: larik JSON {kode, import_key, tanggal, pct_sebelum, pct_baru, tagihan, retensi, no_invoice, keterangan}.
-- Proyek dicari berdasarkan kode; baris tanpa proyek yang cocok dilaporkan sebagai galat.
create or replace function public.fn_import_progress_logs(p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r        jsonb;
  v_pid    bigint;
  v_n      integer;
  v_ins    integer := 0;
  v_skip   integer := 0;
  v_noproj integer := 0;
  v_errors jsonb := '[]'::jsonb;
begin
  if auth.uid() is not null and not public.app_is_admin() then
    raise exception 'Hanya admin yang dapat mengimpor riwayat progres' using errcode = '42501';
  end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    begin
      select id into v_pid from public.projects where kode = btrim(r ->> 'kode');
      if v_pid is null then
        v_noproj := v_noproj + 1;
        continue;
      end if;
      insert into public.legacy_progress_logs (project_id, tanggal, pct_sebelum, pct_baru, tagihan, retensi, no_invoice, keterangan, import_key)
      values (v_pid, nullif(r ->> 'tanggal', '')::date, nullif(r ->> 'pct_sebelum', '')::numeric, nullif(r ->> 'pct_baru', '')::numeric,
              nullif(r ->> 'tagihan', '')::numeric, nullif(r ->> 'retensi', '')::numeric,
              nullif(btrim(r ->> 'no_invoice'), ''), nullif(btrim(r ->> 'keterangan'), ''), r ->> 'import_key')
      on conflict (import_key) do nothing;
      get diagnostics v_n = row_count;
      if v_n = 1 then v_ins := v_ins + 1; else v_skip := v_skip + 1; end if;
    exception when others then
      v_errors := v_errors || jsonb_build_object('kode', r ->> 'kode', 'pesan', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('dimasukkan', v_ins, 'dilewati', v_skip, 'tanpa_proyek', v_noproj, 'galat', v_errors);
end $$;

revoke execute on function public._master_id(text, text) from public, anon, authenticated;
revoke execute on function public.fn_import_projects(jsonb, boolean) from public, anon;
revoke execute on function public.fn_finalize_import() from public, anon;
revoke execute on function public.fn_import_progress_logs(jsonb) from public, anon;
grant  execute on function public.fn_import_projects(jsonb, boolean) to authenticated;
grant  execute on function public.fn_finalize_import() to authenticated;
grant  execute on function public.fn_import_progress_logs(jsonb) to authenticated;

-- ---------- 7. VIEW DAFTAR PROYEK ------------------------------------
-- Satu baris per proyek dengan nama master, progres terbaru, dan status kesehatan.
create or replace view public.v_projects_list with (security_invoker = true) as
select
  p.id, p.kode, p.kode_sementara, p.nama, p.nama_pekerjaan, p.kode_spi, p.tahun_kontrak,
  p.lifecycle_status, p.retensi_status, p.kategori_usaha,
  p.region_id, r.nama as wilayah, p.area_id, a.nama as area, p.type_id, t.nama as jenis, p.pm_id, m.nama as pic_teknik,
  p.tgl_mulai, p.target_selesai, p.tgl_bast, p.nilai_kontrak, p.progres_legacy,
  l.aktual_kumulatif as aktual, l.target_kumulatif as target, l.deviasi, l.tanggal_minggu as minggu_laporan,
  h.health_status, coalesce(h.alert_aktif, 0) as alert_aktif,
  (p.lifecycle_status in ('planning', 'in_progress') and (p.tgl_mulai is null or p.target_selesai is null)) as perlu_dilengkapi
from public.projects p
left join public.regions r on r.id = p.region_id
left join public.areas a on a.id = p.area_id
left join public.project_types t on t.id = p.type_id
left join public.project_managers m on m.id = p.pm_id
left join public.v_project_latest l on l.project_id = p.id
left join public.v_project_health h on h.project_id = p.id;

revoke all on public.v_projects_list from anon;
