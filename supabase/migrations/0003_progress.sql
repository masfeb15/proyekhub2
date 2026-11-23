-- =====================================================================
-- 0003_progress.sql  —  Project Controller (Tahap 3, langkah C)
-- Isi: item_key (identitas item lintas versi RAB), target progres, laporan
--      progres mingguan (persen kumulatif per item), fungsi kirim laporan
--      (validasi + snapshot), view progres, deviasi, dan progres per kategori.
-- Prasyarat: 0001 dan 0002 sudah berhasil dijalankan.
--
-- Konsep penting
--   * "Minggu" diidentifikasi dengan tanggal SENIN awal minggu (tanggal_minggu).
--   * Setiap laporan menyimpan SNAPSHOT LENGKAP persen semua item RAB aktif.
--   * Persen histori tidak pernah ditimpa. Progres semua minggu dihitung dengan
--     bobot RAB aktif (hitung ulang saat addendum); nilai yang dilaporkan saat
--     itu tetap tersimpan di kolom reported_progress untuk audit.
--   * Penulisan laporan hanya lewat fungsi fn_submit_progress_report (satu panggilan,
--     cocok untuk antrean "kirim saat online" dari PWA).
-- =====================================================================

-- ---------- 1. IDENTITAS ITEM LINTAS VERSI ---------------------------
-- Item hasil salinan addendum membawa item_key yang sama, sehingga histori
-- progres tetap tersambung ke item yang sama walau id baris berbeda.
alter table public.boq_items add column item_key uuid not null default gen_random_uuid();
alter table public.boq_items add constraint uq_boq_item_key unique (version_id, item_key);

create or replace function public.fn_create_addendum(
  p_project_id  bigint,
  p_jenis       public.boq_version_type,
  p_alasan      text,
  p_tgl_berlaku date default current_date
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_active public.boq_versions;
  v_new    bigint;
  v_sec    bigint;
  s        record;
begin
  if not public.app_can_write() then
    raise exception 'Tidak berwenang membuat addendum' using errcode = '42501';
  end if;
  if p_jenis not in ('tambah', 'kurang') then
    raise exception 'Jenis addendum harus tambah atau kurang';
  end if;

  select * into v_active from public.boq_versions
   where project_id = p_project_id and status = 'aktif';
  if not found then
    raise exception 'Proyek belum memiliki RAB aktif';
  end if;
  if exists (select 1 from public.boq_versions where project_id = p_project_id and status = 'draft') then
    raise exception 'Masih ada versi RAB draft; selesaikan atau hapus terlebih dahulu';
  end if;

  insert into public.boq_versions (project_id, jenis, tgl_berlaku, alasan, created_by)
  values (p_project_id, p_jenis, p_tgl_berlaku, p_alasan, auth.uid())
  returning id into v_new;

  for s in select * from public.boq_sections where version_id = v_active.id order by urutan, id loop
    insert into public.boq_sections (version_id, nomor, nama, urutan, kategori)
    values (v_new, s.nomor, s.nama, s.urutan, s.kategori)
    returning id into v_sec;

    insert into public.boq_items (version_id, section_id, item_key, kode, uraian, kategori, satuan, volume, harga_satuan, urutan)
    select v_new, v_sec, item_key, kode, uraian, kategori, satuan, volume, harga_satuan, urutan
      from public.boq_items where section_id = s.id;
  end loop;

  return v_new;
end $$;

-- ---------- 2. TABEL -------------------------------------------------
create table public.progress_targets (
  id                bigint generated always as identity primary key,
  project_id        bigint not null references public.projects (id) on delete cascade,
  tanggal_minggu    date not null,                         -- Senin awal minggu
  target_kumulatif  numeric(7, 4) not null check (target_kumulatif between 0 and 100),
  is_manual         boolean not null default false,
  updated_at        timestamptz not null default now(),
  constraint uq_target_week unique (project_id, tanggal_minggu),
  constraint chk_target_monday check (extract(isodow from tanggal_minggu) = 1)
);

create table public.progress_reports (
  id                 bigint generated always as identity primary key,
  project_id         bigint not null references public.projects (id) on delete cascade,
  tanggal_minggu     date not null,                        -- Senin awal minggu
  boq_version_id     bigint not null references public.boq_versions (id),
  reported_progress  numeric(7, 4) not null default 0,     -- snapshot nilai saat dilaporkan
  catatan            text,
  dibuat_oleh        uuid references public.profiles (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint uq_report_week unique (project_id, tanggal_minggu),
  constraint chk_report_monday check (extract(isodow from tanggal_minggu) = 1)
);
create index idx_reports_project_week on public.progress_reports (project_id, tanggal_minggu desc);

create table public.progress_items (
  id                bigint generated always as identity primary key,
  report_id         bigint not null references public.progress_reports (id) on delete cascade,
  item_key          uuid not null,                         -- merujuk boq_items.item_key (lintas versi)
  percent_complete  numeric(5, 2) not null check (percent_complete between 0 and 100),
  catatan           text,
  constraint uq_progress_item unique (report_id, item_key)
);
create index idx_progress_items_key on public.progress_items (item_key);

create trigger aud_progress_targets after insert or update or delete on public.progress_targets for each row execute function public.log_audit();
create trigger aud_progress_reports after insert or update or delete on public.progress_reports for each row execute function public.log_audit();
create trigger aud_progress_items   after insert or update or delete on public.progress_items   for each row execute function public.log_audit();

-- ---------- 3. FUNGSI: KIRIM LAPORAN MINGGUAN ------------------------
-- p_items: [{"item_key":"<uuid>","percent":60,"catatan":"opsional"}, ...]
--   Hanya item yang berubah yang perlu dikirim; item lain otomatis memakai nilai
--   laporan minggu sebelumnya (atau 0 jika belum pernah dilaporkan).
-- p_expected_updated_at: updated_at laporan minggu itu saat draf dimulai (null jika
--   belum ada laporan). Jika berbeda dari kondisi server, dilempar galat KONFLIK (PC409)
--   sehingga laporan orang lain tidak tertimpa diam-diam.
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
  return v_report;
end $$;

revoke execute on function public.fn_submit_progress_report(bigint, date, jsonb, text, timestamptz) from public, anon;
grant  execute on function public.fn_submit_progress_report(bigint, date, jsonb, text, timestamptz) to authenticated;

-- ---------- 4. VIEW --------------------------------------------------
-- Progres aktual tiap laporan, dihitung ulang dengan bobot RAB AKTIF.
-- reported_progress = nilai yang dilaporkan saat itu (snapshot, tidak berubah).
create or replace view public.v_project_progress with (security_invoker = true) as
select
  r.id as report_id, r.project_id, r.tanggal_minggu, r.boq_version_id, r.reported_progress,
  coalesce(sum(w.bobot * coalesce(pi.percent_complete, 0) / 100.0), 0) as aktual_kumulatif
from public.progress_reports r
join public.boq_versions av on av.project_id = r.project_id and av.status = 'aktif'
join public.boq_items ai on ai.version_id = av.id
join public.v_boq_item_weights w on w.item_id = ai.id
left join public.progress_items pi on pi.report_id = r.id and pi.item_key = ai.item_key
group by r.id;

-- Target, deviasi (aktual - target), dan kenaikan mingguan.
create or replace view public.v_project_deviation with (security_invoker = true) as
select
  p.report_id, p.project_id, p.tanggal_minggu, p.aktual_kumulatif, p.reported_progress,
  t.target_kumulatif,
  p.aktual_kumulatif - t.target_kumulatif as deviasi,
  p.aktual_kumulatif - lag(p.aktual_kumulatif) over (partition by p.project_id order by p.tanggal_minggu) as kenaikan_mingguan
from public.v_project_progress p
left join public.progress_targets t
       on t.project_id = p.project_id and t.tanggal_minggu = p.tanggal_minggu;

-- Kondisi terbaru tiap proyek.
create or replace view public.v_project_latest with (security_invoker = true) as
select distinct on (project_id) *
from public.v_project_deviation
order by project_id, tanggal_minggu desc;

-- Progres per kategori MEP (0-100 di dalam kategori) dan kontribusinya terhadap total.
create or replace view public.v_progress_by_category with (security_invoker = true) as
select
  r.id as report_id, r.project_id, r.tanggal_minggu, ai.kategori,
  sum(w.bobot) as bobot_kategori,
  case when sum(w.bobot) > 0
       then sum(w.bobot * coalesce(pi.percent_complete, 0) / 100.0) / sum(w.bobot) * 100
       else 0 end as progres_kategori,
  sum(w.bobot * coalesce(pi.percent_complete, 0) / 100.0) as kontribusi
from public.progress_reports r
join public.boq_versions av on av.project_id = r.project_id and av.status = 'aktif'
join public.boq_items ai on ai.version_id = av.id
join public.v_boq_item_weights w on w.item_id = ai.id
left join public.progress_items pi on pi.report_id = r.id and pi.item_key = ai.item_key
group by r.id, r.project_id, r.tanggal_minggu, ai.kategori;

-- ---------- 5. RLS ---------------------------------------------------
alter table public.progress_targets enable row level security;
alter table public.progress_reports enable row level security;
alter table public.progress_items   enable row level security;

-- Target: baca pengguna aktif; tulis admin/controller (edit manual lewat aplikasi)
create policy targets_select on public.progress_targets for select to authenticated using (public.app_is_active());
create policy targets_insert on public.progress_targets for insert to authenticated with check (public.app_can_write());
create policy targets_update on public.progress_targets for update to authenticated
  using (public.app_can_write()) with check (public.app_can_write());
create policy targets_delete on public.progress_targets for delete to authenticated using (public.app_can_write());

-- Laporan dan item: baca pengguna aktif; TIDAK ada kebijakan tulis langsung.
-- Penulisan hanya lewat fn_submit_progress_report (security definer); hapus hanya admin.
create policy reports_select on public.progress_reports for select to authenticated using (public.app_is_active());
create policy reports_delete on public.progress_reports for delete to authenticated using (public.app_is_admin());
create policy pitems_select  on public.progress_items   for select to authenticated using (public.app_is_active());

revoke all on public.progress_targets, public.progress_reports, public.progress_items,
              public.v_project_progress, public.v_project_deviation, public.v_project_latest,
              public.v_progress_by_category from anon;
