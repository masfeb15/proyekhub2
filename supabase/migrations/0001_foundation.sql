-- =====================================================================
-- 0001_foundation.sql  —  Project Controller (Tahap 3, langkah A)
-- Isi: enum, master data, profiles + role, pengaturan, kalender kerja,
--      proyek, anggota proyek, audit log, dan RLS dasar.
-- Jalankan di Supabase: SQL Editor -> New query -> tempel -> Run.
-- =====================================================================

-- ---------- 1. ENUM --------------------------------------------------
create type public.app_role          as enum ('admin', 'controller', 'viewer');
create type public.lifecycle_status  as enum ('planning', 'in_progress', 'completed', 'cancelled');
create type public.health_status     as enum ('on_track', 'warning', 'critical');
create type public.mep_category      as enum ('mechanical', 'electrical', 'plumbing',
                                              'fire_protection', 'hvac', 'medical_gas', 'other');
create type public.boq_version_type  as enum ('awal', 'tambah', 'kurang');
create type public.alert_level       as enum ('warning', 'critical');
create type public.note_kind         as enum ('catatan', 'kendala');
create type public.note_priority     as enum ('rendah', 'sedang', 'tinggi');
create type public.note_status       as enum ('terbuka', 'ditangani', 'selesai');
create type public.attachment_kind   as enum ('foto', 'dokumen');
create type public.calendar_kind     as enum ('libur_nasional', 'cuti_bersama', 'libur_khusus');

-- ---------- 2. FUNGSI UMUM -------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------- 3. PROFIL PENGGUNA ---------------------------------------
-- Pengguna baru otomatis berstatus viewer dan NONAKTIF sampai admin mengaktifkan.
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  nama        text not null,
  role        public.app_role not null default 'viewer',
  is_active   boolean not null default false,
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nama)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nama', split_part(new.email, '@', 1)));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Fungsi bantu role (dipakai oleh kebijakan RLS)
create or replace function public.app_current_role()
returns public.app_role language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and is_active
$$;

create or replace function public.app_is_active()
returns boolean language sql stable security definer set search_path = public as $$
  select public.app_current_role() is not null
$$;

create or replace function public.app_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_current_role() = 'admin', false)
$$;

create or replace function public.app_can_write()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_current_role() in ('admin', 'controller'), false)
$$;

-- ---------- 4. MASTER DATA -------------------------------------------
create table public.regions (
  id bigint generated always as identity primary key,
  nama text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.customers (
  id bigint generated always as identity primary key,
  nama text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.project_types (
  id bigint generated always as identity primary key,
  nama text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.project_managers (
  id bigint generated always as identity primary key,
  nama text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- 5. PENGATURAN SISTEM & KALENDER KERJA --------------------
create table public.system_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id)
);
create trigger trg_settings_updated before update on public.system_settings
  for each row execute function public.set_updated_at();

-- Nilai awal (bisa diubah admin lewat halaman Pengaturan)
insert into public.system_settings (key, value) values
  ('work_days',         '[1,2,3,4,5,6]'::jsonb),            -- ISO: 1=Senin ... 6=Sabtu
  ('ppn_rate_default',  '11'::jsonb),
  ('target_phase_gains','[10,20,30,40]'::jsonb),            -- kenaikan poin per fase; kumulatif 10/30/60/100
  ('health_thresholds', '{"warning_deviation":-5,"critical_deviation":-10,"stagnant_weeks":3}'::jsonb)
on conflict (key) do nothing;

create table public.work_calendar (
  tanggal     date primary key,
  keterangan  text not null,
  jenis       public.calendar_kind not null
);

-- ---------- 6. PROYEK ------------------------------------------------
create table public.projects (
  id                bigint generated always as identity primary key,
  kode              text not null unique,
  kode_spi          text,
  nama              text not null,
  customer_id       bigint references public.customers (id),
  lokasi            text,
  region_id         bigint references public.regions (id),
  type_id           bigint references public.project_types (id),
  pm_id             bigint references public.project_managers (id),
  pic_teknik        text,
  kategori_default  public.mep_category not null default 'other',
  tgl_mulai         date not null,
  target_selesai    date not null,
  tgl_bast          date,
  nilai_kontrak     numeric(18, 2) not null default 0,        -- sebelum PPN
  ppn_rate          numeric(5, 2)  not null default 11,
  lifecycle_status  public.lifecycle_status not null default 'planning',
  created_by        uuid references public.profiles (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint chk_projects_target check (target_selesai >= tgl_mulai),
  constraint chk_projects_bast   check (tgl_bast is null or tgl_bast >= tgl_mulai),
  constraint chk_projects_nilai  check (nilai_kontrak >= 0),
  constraint chk_projects_ppn    check (ppn_rate between 0 and 100)
);
create index idx_projects_region    on public.projects (region_id);
create index idx_projects_pm        on public.projects (pm_id);
create index idx_projects_lifecycle on public.projects (lifecycle_status);
create trigger trg_projects_updated before update on public.projects
  for each row execute function public.set_updated_at();

-- Disiapkan untuk pembatasan akses per proyek (site coordinator di masa depan).
-- Belum dipakai oleh kebijakan RLS saat ini.
create table public.project_members (
  project_id  bigint not null references public.projects (id) on delete cascade,
  user_id     uuid   not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (project_id, user_id)
);

-- ---------- 7. AUDIT LOG ---------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  user_id     uuid,
  tabel       text not null,
  record_id   text,
  aksi        text not null,
  data_lama   jsonb,
  data_baru   jsonb,
  waktu       timestamptz not null default now()
);
create index idx_audit_tabel_record on public.audit_logs (tabel, record_id);
create index idx_audit_waktu        on public.audit_logs (waktu desc);

create or replace function public.log_audit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  old_j jsonb;
  new_j jsonb;
  j     jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then old_j := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then new_j := to_jsonb(new); end if;
  j := coalesce(new_j, old_j);

  insert into public.audit_logs (user_id, tabel, record_id, aksi, data_lama, data_baru)
  values (
    auth.uid(),
    tg_table_name,
    coalesce(j ->> 'id', j ->> 'key', j ->> 'tanggal',
             (j ->> 'project_id') || ':' || (j ->> 'user_id')),
    tg_op,
    old_j,
    new_j
  );
  return null;
end $$;

-- Pasang audit pada semua tabel dasar
create trigger aud_profiles         after insert or update or delete on public.profiles         for each row execute function public.log_audit();
create trigger aud_regions          after insert or update or delete on public.regions          for each row execute function public.log_audit();
create trigger aud_customers        after insert or update or delete on public.customers        for each row execute function public.log_audit();
create trigger aud_project_types    after insert or update or delete on public.project_types    for each row execute function public.log_audit();
create trigger aud_project_managers after insert or update or delete on public.project_managers for each row execute function public.log_audit();
create trigger aud_settings         after insert or update or delete on public.system_settings  for each row execute function public.log_audit();
create trigger aud_work_calendar    after insert or update or delete on public.work_calendar    for each row execute function public.log_audit();
create trigger aud_projects         after insert or update or delete on public.projects         for each row execute function public.log_audit();
create trigger aud_project_members  after insert or update or delete on public.project_members  for each row execute function public.log_audit();

-- ---------- 8. ROW LEVEL SECURITY ------------------------------------
alter table public.profiles         enable row level security;
alter table public.regions          enable row level security;
alter table public.customers        enable row level security;
alter table public.project_types    enable row level security;
alter table public.project_managers enable row level security;
alter table public.system_settings  enable row level security;
alter table public.work_calendar    enable row level security;
alter table public.projects         enable row level security;
alter table public.project_members  enable row level security;
alter table public.audit_logs       enable row level security;

-- profiles: pengguna aktif bisa melihat daftar; hanya admin mengubah (role, aktif, nama)
create policy profiles_select on public.profiles for select to authenticated
  using (public.app_is_active() or id = auth.uid());
create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.app_is_admin()) with check (public.app_is_admin());

-- master data: baca semua pengguna aktif; tulis admin/controller; hapus admin
do $$
declare t text;
begin
  foreach t in array array['regions', 'customers', 'project_types', 'project_managers'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.app_is_active())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.app_can_write())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.app_can_write()) with check (public.app_can_write())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.app_is_admin())', t || '_delete', t);
  end loop;
end $$;

-- pengaturan & kalender: baca pengguna aktif; tulis hanya admin
do $$
declare t text;
begin
  foreach t in array array['system_settings', 'work_calendar'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.app_is_active())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.app_is_admin())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.app_is_admin()) with check (public.app_is_admin())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.app_is_admin())', t || '_delete', t);
  end loop;
end $$;

-- proyek: baca pengguna aktif; tulis admin/controller; hapus admin
create policy projects_select on public.projects for select to authenticated using (public.app_is_active());
create policy projects_insert on public.projects for insert to authenticated with check (public.app_can_write());
create policy projects_update on public.projects for update to authenticated
  using (public.app_can_write()) with check (public.app_can_write());
create policy projects_delete on public.projects for delete to authenticated using (public.app_is_admin());

-- anggota proyek: baca pengguna aktif; kelola admin
create policy members_select on public.project_members for select to authenticated using (public.app_is_active());
create policy members_write  on public.project_members for all    to authenticated
  using (public.app_is_admin()) with check (public.app_is_admin());

-- audit log: hanya admin yang boleh membaca; tidak ada kebijakan tulis (diisi trigger)
create policy audit_select_admin on public.audit_logs for select to authenticated using (public.app_is_admin());

-- Cabut akses anonim dan akses tulis langsung ke audit log
revoke all on all tables in schema public from anon;
revoke insert, update, delete on public.audit_logs from authenticated;

-- ---------- 9. LANGKAH MANUAL SETELAH MENJALANKAN FILE INI -----------
-- (a) Matikan pendaftaran publik: Authentication -> Providers/Settings -> nonaktifkan "Allow new users to sign up".
-- (b) Buat akun pertama (Authentication -> Users -> Add user), lalu jadikan admin:
--       update public.profiles
--          set role = 'admin', is_active = true
--        where id = (select id from auth.users where email = 'EMAIL_ANDA@contoh.com');
