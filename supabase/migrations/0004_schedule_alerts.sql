-- =====================================================================
-- 0004_schedule_alerts.sql  —  Project Controller (Tahap 3, langkah D)
-- Isi: aktivitas jadwal, milestone, catatan lapangan dan kendala, lampiran foto
--      (metadata), aturan alert (dapat dikonfigurasi), tabel alert, view status.
-- Prasyarat: 0001, 0002, 0003 sudah berhasil dijalankan.
-- Catatan: pengisian tabel alerts dilakukan oleh fungsi di langkah E.
--          Bucket penyimpanan foto dibuat di langkah F.
-- =====================================================================

-- ---------- 1. JADWAL ------------------------------------------------
create table public.activities (
  id               bigint generated always as identity primary key,
  project_id       bigint not null references public.projects (id) on delete cascade,
  nama             text not null,
  urutan           integer not null default 0,
  kategori         public.mep_category,                    -- opsional, kaitan dengan kategori MEP
  rencana_mulai    date not null,
  rencana_selesai  date not null,
  aktual_mulai     date,
  aktual_selesai   date,
  persen_selesai   numeric(5, 2) not null default 0 check (persen_selesai between 0 and 100),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint chk_act_rencana check (rencana_selesai >= rencana_mulai),
  constraint chk_act_aktual  check (aktual_selesai is null or (aktual_mulai is not null and aktual_selesai >= aktual_mulai)),
  constraint chk_act_selesai check (aktual_selesai is null or persen_selesai = 100),
  constraint chk_act_mulai   check (persen_selesai = 0 or aktual_mulai is not null)
);
create index idx_activities_project on public.activities (project_id, rencana_mulai);
create trigger trg_activities_updated before update on public.activities
  for each row execute function public.set_updated_at();

create table public.milestones (
  id            bigint generated always as identity primary key,
  project_id    bigint not null references public.projects (id) on delete cascade,
  nama          text not null,
  tanggal       date not null,                             -- tanggal rencana
  tercapai      boolean not null default false,
  tgl_tercapai  date,
  constraint chk_ms_tercapai check (not tercapai or tgl_tercapai is not null)
);
create index idx_milestones_project on public.milestones (project_id, tanggal);

-- ---------- 2. CATATAN LAPANGAN DAN KENDALA --------------------------
create table public.field_notes (
  id            bigint generated always as identity primary key,
  project_id    bigint not null references public.projects (id) on delete cascade,
  tanggal       date not null default current_date,
  jenis         public.note_kind not null,
  judul         text not null,
  isi           text,
  prioritas     public.note_priority,                      -- hanya untuk kendala
  status        public.note_status,                        -- hanya untuk kendala
  selesai_pada  timestamptz,
  selesai_oleh  uuid references public.profiles (id),
  dibuat_oleh   uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint uq_note_project unique (id, project_id),
  constraint chk_note_jenis check (
    (jenis = 'catatan' and prioritas is null and status is null) or
    (jenis = 'kendala' and prioritas is not null and status is not null)
  )
);
create index idx_notes_project on public.field_notes (project_id, tanggal desc);
create index idx_notes_open_issues on public.field_notes (project_id) where jenis = 'kendala' and status <> 'selesai';

create or replace function public.field_notes_defaults()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.dibuat_oleh := coalesce(new.dibuat_oleh, auth.uid());
    if new.jenis = 'kendala' then
      new.prioritas := coalesce(new.prioritas, 'sedang');
      new.status    := coalesce(new.status, 'terbuka');
    end if;
  else
    new.updated_at := now();
  end if;
  if new.jenis = 'kendala' then
    if new.status = 'selesai' then
      if tg_op = 'INSERT' then
        new.selesai_pada := now();
        new.selesai_oleh := auth.uid();
      elsif old.status is distinct from 'selesai'::public.note_status then
        new.selesai_pada := now();
        new.selesai_oleh := auth.uid();
      end if;
    else
      new.selesai_pada := null;
      new.selesai_oleh := null;
    end if;
  end if;
  return new;
end $$;
create trigger trg_notes_defaults before insert or update on public.field_notes
  for each row execute function public.field_notes_defaults();

-- ---------- 3. LAMPIRAN (metadata foto; berkas di Supabase Storage) --
-- Laporan progres memiliki kunci (id, project_id) agar lampiran selalu satu proyek dengannya.
alter table public.progress_reports add constraint uq_report_project unique (id, project_id);

create table public.attachments (
  id            bigint generated always as identity primary key,
  project_id    bigint not null references public.projects (id) on delete cascade,
  report_id     bigint,
  item_key      uuid,                                      -- item BOQ terkait (opsional, butuh report_id)
  note_id       bigint,
  storage_path  text not null unique,
  jenis         public.attachment_kind not null default 'foto',
  mime_type     text,
  ukuran_bytes  bigint not null check (ukuran_bytes between 1 and 10485760),   -- maks. 10 MB
  diambil_pada  timestamptz,
  dibuat_oleh   uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  constraint chk_att_item check (item_key is null or report_id is not null),
  constraint fk_att_report foreign key (report_id, project_id)
    references public.progress_reports (id, project_id) on delete set null (report_id),
  constraint fk_att_note foreign key (note_id, project_id)
    references public.field_notes (id, project_id) on delete cascade
);
create index idx_att_project on public.attachments (project_id, created_at desc);
create index idx_att_report  on public.attachments (report_id);
create index idx_att_note    on public.attachments (note_id);

create or replace function public.attachments_defaults()
returns trigger language plpgsql as $$
begin
  new.dibuat_oleh := coalesce(new.dibuat_oleh, auth.uid());
  return new;
end $$;
create trigger trg_att_defaults before insert on public.attachments
  for each row execute function public.attachments_defaults();

-- ---------- 4. ATURAN ALERT DAN ALERT --------------------------------
create table public.alert_rules (
  id         bigint generated always as identity primary key,
  kode       text not null unique,
  nama       text not null,
  deskripsi  text,
  level      public.alert_level not null,                  -- level dasar
  parameter  jsonb not null default '{}'::jsonb,           -- ambang; bisa diubah admin
  is_active  boolean not null default true
);

-- Nilai awal diambil dari pengaturan ambang di langkah A agar konsisten.
insert into public.alert_rules (kode, nama, deskripsi, level, parameter)
values
 ('DEVIASI_NEGATIF', 'Progres aktual di bawah target',
  'Deviasi (aktual - target) mencapai ambang. Level warning pada ambang warning, critical pada ambang critical.',
  'warning',
  jsonb_build_object(
    'warning',  coalesce((select (value ->> 'warning_deviation')::numeric  from public.system_settings where key = 'health_thresholds'), -5),
    'critical', coalesce((select (value ->> 'critical_deviation')::numeric from public.system_settings where key = 'health_thresholds'), -10))),
 ('PROGRES_STAGNAN', 'Progres tidak meningkat',
  'Tidak ada kenaikan progres selama beberapa minggu laporan berturut-turut.',
  'critical',
  jsonb_build_object('minggu',
    coalesce((select (value ->> 'stagnant_weeks')::integer from public.system_settings where key = 'health_thresholds'), 3))),
 ('LEWAT_TARGET_SELESAI', 'Melewati target selesai',
  'Tanggal target selesai terlewati tetapi progres belum 100%.',
  'critical', '{}'::jsonb),
 ('MENDEKATI_DEADLINE', 'Mendekati deadline',
  'Sisa hari menuju target selesai kurang dari batas, sementara progres masih di bawah batas minimal.',
  'warning', jsonb_build_object('hari', 14, 'progres_min', 90)),
 ('AKTIVITAS_TERLAMBAT', 'Aktivitas jadwal terlambat',
  'Ada aktivitas yang terlambat. Menjadi critical jika jumlahnya mencapai batas.',
  'warning', jsonb_build_object('critical_jumlah', 3)),
 ('KENDALA_TINGGI_TERBUKA', 'Kendala prioritas tinggi masih terbuka',
  'Ada kendala berprioritas tinggi yang belum selesai.',
  'critical', '{}'::jsonb);

-- Ambang kini hidup di alert_rules (satu sumber kebenaran); pengaturan lama dihapus.
delete from public.system_settings where key = 'health_thresholds';
-- Toleransi keterlambatan aktivitas (poin persen terhadap rencana) untuk status "berpotensi terlambat".
insert into public.system_settings (key, value) values ('activity_lag_tolerance', '20'::jsonb)
on conflict (key) do nothing;

create table public.alerts (
  id                 bigint generated always as identity primary key,
  project_id         bigint not null references public.projects (id) on delete cascade,
  rule_id            bigint not null references public.alert_rules (id),
  level              public.alert_level not null,
  pesan              text not null,
  ref_id             bigint,                               -- mis. id aktivitas atau kendala terkait
  dibuat_pada        timestamptz not null default now(),
  diselesaikan_pada  timestamptz,                          -- diisi otomatis saat kondisi pulih
  diakui_pada        timestamptz,                          -- ditandai "sudah dilihat" oleh pengguna
  diakui_oleh        uuid references public.profiles (id)
);
-- Satu alert aktif per (proyek, aturan, referensi)
create unique index uq_alert_active on public.alerts (project_id, rule_id, coalesce(ref_id, 0))
  where diselesaikan_pada is null;
create index idx_alerts_project on public.alerts (project_id, dibuat_pada desc);
create index idx_alerts_open    on public.alerts (level) where diselesaikan_pada is null;

create or replace function public.alerts_ack()
returns trigger language plpgsql as $$
begin
  if new.diakui_pada is distinct from old.diakui_pada then
    new.diakui_oleh := case when new.diakui_pada is null then null else auth.uid() end;
  end if;
  return new;
end $$;
create trigger trg_alerts_ack before update on public.alerts
  for each row execute function public.alerts_ack();

-- ---------- 5. AUDIT -------------------------------------------------
create trigger aud_activities  after insert or update or delete on public.activities  for each row execute function public.log_audit();
create trigger aud_milestones  after insert or update or delete on public.milestones  for each row execute function public.log_audit();
create trigger aud_field_notes after insert or update or delete on public.field_notes for each row execute function public.log_audit();
create trigger aud_attachments after insert or update or delete on public.attachments for each row execute function public.log_audit();
create trigger aud_alert_rules after insert or update or delete on public.alert_rules for each row execute function public.log_audit();

-- ---------- 6. VIEW STATUS -------------------------------------------
-- Status aktivitas: selesai > terlambat > berpotensi_terlambat > berjalan > belum_mulai
create or replace view public.v_activity_status with (security_invoker = true) as
select
  a.*,
  round(pr.persen_rencana, 2) as persen_rencana,
  case
    when a.aktual_selesai is not null or a.persen_selesai = 100 then 'selesai'
    when a.rencana_selesai < current_date                       then 'terlambat'
    when a.aktual_mulai is null and a.rencana_mulai < current_date then 'terlambat'
    when a.persen_selesai < pr.persen_rencana - tol.v           then 'berpotensi_terlambat'
    when a.aktual_mulai is not null                             then 'berjalan'
    else 'belum_mulai'
  end as status
from public.activities a
cross join lateral (
  select case
    when current_date < a.rencana_mulai    then 0::numeric
    when current_date >= a.rencana_selesai then 100::numeric
    else (current_date - a.rencana_mulai + 1)::numeric / (a.rencana_selesai - a.rencana_mulai + 1) * 100
  end as persen_rencana
) pr
cross join lateral (
  select coalesce((select (value #>> '{}')::numeric from public.system_settings where key = 'activity_lag_tolerance'), 20) as v
) tol;

create or replace view public.v_milestone_status with (security_invoker = true) as
select m.*,
  case when m.tercapai then 'tercapai'
       when m.tanggal < current_date then 'terlambat'
       else 'akan_datang' end as status
from public.milestones m;

-- Kendala yang belum selesai (untuk panel "Perlu tindakan segera")
create or replace view public.v_open_issues with (security_invoker = true) as
select
  n.id as note_id, n.project_id, p.kode as kode_proyek, p.nama as nama_proyek,
  n.judul, n.isi, n.prioritas, n.status, n.tanggal,
  (current_date - n.tanggal) as umur_hari
from public.field_notes n
join public.projects p on p.id = n.project_id
where n.jenis = 'kendala' and n.status <> 'selesai';

-- ---------- 7. RLS ---------------------------------------------------
alter table public.activities  enable row level security;
alter table public.milestones  enable row level security;
alter table public.field_notes enable row level security;
alter table public.attachments enable row level security;
alter table public.alert_rules enable row level security;
alter table public.alerts      enable row level security;

-- aktivitas, milestone, catatan: baca pengguna aktif; tulis admin/controller; hapus admin/controller
do $$
declare t text;
begin
  foreach t in array array['activities', 'milestones', 'field_notes'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.app_is_active())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.app_can_write())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.app_can_write()) with check (public.app_can_write())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.app_can_write())', t || '_delete', t);
  end loop;
end $$;

-- lampiran: baca pengguna aktif; tambah admin/controller; tidak ada ubah; hapus admin atau pembuatnya
create policy att_select on public.attachments for select to authenticated using (public.app_is_active());
create policy att_insert on public.attachments for insert to authenticated with check (public.app_can_write());
create policy att_delete on public.attachments for delete to authenticated
  using (public.app_is_admin() or (public.app_can_write() and dibuat_oleh = auth.uid()));

-- aturan alert: baca pengguna aktif; ubah hanya admin
create policy rules_select on public.alert_rules for select to authenticated using (public.app_is_active());
create policy rules_update on public.alert_rules for update to authenticated
  using (public.app_is_admin()) with check (public.app_is_admin());

-- alert: baca pengguna aktif; pengguna hanya boleh menandai "diakui" (izin kolom); diisi oleh fungsi langkah E
create policy alerts_select on public.alerts for select to authenticated using (public.app_is_active());
create policy alerts_update on public.alerts for update to authenticated
  using (public.app_can_write()) with check (public.app_can_write());
revoke insert, update, delete on public.alerts from authenticated;
grant  update (diakui_pada) on public.alerts to authenticated;

revoke all on public.activities, public.milestones, public.field_notes, public.attachments,
              public.alert_rules, public.alerts, public.v_activity_status,
              public.v_milestone_status, public.v_open_issues from anon;
