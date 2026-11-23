-- =====================================================================
-- 0002_boq.sql  —  Project Controller (Tahap 3, langkah B)
-- Isi: versi RAB (awal/addendum), bagian, item BOQ, bobot, view total,
--      fungsi addendum dan aktivasi versi, kunci perubahan RAB aktif, RLS.
-- Prasyarat: 0001_foundation.sql sudah berhasil dijalankan.
-- =====================================================================

create type public.boq_version_status as enum ('draft', 'aktif', 'arsip');

-- ---------- 1. TABEL -------------------------------------------------
create table public.boq_versions (
  id           bigint generated always as identity primary key,
  project_id   bigint not null references public.projects (id) on delete cascade,
  version_no   integer not null,                       -- diisi otomatis oleh trigger
  jenis        public.boq_version_type not null,       -- awal | tambah | kurang
  status       public.boq_version_status not null default 'draft',
  tgl_berlaku  date not null default current_date,
  alasan       text,
  created_by   uuid references public.profiles (id),
  created_at   timestamptz not null default now(),
  constraint uq_boq_version_no unique (project_id, version_no)
);
-- Maksimal satu versi aktif dan satu draft per proyek
create unique index uq_boq_one_active on public.boq_versions (project_id) where status = 'aktif';
create unique index uq_boq_one_draft  on public.boq_versions (project_id) where status = 'draft';

create table public.boq_sections (
  id          bigint generated always as identity primary key,
  version_id  bigint not null references public.boq_versions (id) on delete cascade,
  nomor       text not null,                           -- I, II, III ...
  nama        text not null,
  urutan      integer not null default 0,
  kategori    public.mep_category not null default 'other',
  constraint uq_boq_section_nomor unique (version_id, nomor),
  constraint uq_boq_section_ver   unique (id, version_id)   -- untuk FK gabungan dari item
);

create table public.boq_items (
  id            bigint generated always as identity primary key,
  version_id    bigint not null,
  section_id    bigint not null,
  kode          text not null,                         -- contoh: II.3
  uraian        text not null,
  kategori      public.mep_category not null default 'other',
  satuan        text,
  volume        numeric(18, 4) not null default 0 check (volume >= 0),
  harga_satuan  numeric(18, 2) not null default 0 check (harga_satuan >= 0),
  nilai         numeric(20, 2) generated always as (round(volume * harga_satuan, 2)) stored,
  urutan        integer not null default 0,
  constraint uq_boq_item_kode unique (version_id, kode),
  -- item harus berada pada bagian dari versi yang sama
  constraint fk_boq_item_section foreign key (section_id, version_id)
    references public.boq_sections (id, version_id) on delete cascade
);
create index idx_boq_items_version on public.boq_items (version_id);
create index idx_boq_items_section on public.boq_items (section_id);

-- ---------- 2. ATURAN VERSI (trigger) --------------------------------
create or replace function public.guard_boq_version()
returns trigger language plpgsql as $$
declare
  n integer;
begin
  if tg_op = 'INSERT' then
    select count(*) into n from public.boq_versions where project_id = new.project_id;
    if n = 0 and new.jenis <> 'awal' then
      raise exception 'Versi RAB pertama suatu proyek harus berjenis awal';
    end if;
    if n > 0 and new.jenis = 'awal' then
      raise exception 'Proyek ini sudah punya RAB awal; gunakan addendum (tambah/kurang)';
    end if;
    if new.status <> 'draft' then
      raise exception 'Versi RAB baru harus berstatus draft';
    end if;
    if new.version_no is null then
      select coalesce(max(version_no), 0) + 1 into new.version_no
        from public.boq_versions where project_id = new.project_id;
    end if;
    return new;

  elsif tg_op = 'UPDATE' then
    if new.project_id <> old.project_id or new.jenis <> old.jenis or new.version_no <> old.version_no then
      raise exception 'Proyek, jenis, dan nomor versi RAB tidak dapat diubah';
    end if;
    if new.status <> old.status
       and coalesce(current_setting('app.boq_status_change', true), '') <> 'on' then
      raise exception 'Status versi RAB hanya dapat diubah lewat fungsi fn_activate_boq_version';
    end if;
    return new;

  else -- DELETE
    -- pg_trigger_depth() > 1 berarti penghapusan berantai dari tabel induk (mis. hapus proyek)
    if old.status <> 'draft' and pg_trigger_depth() = 1 then
      raise exception 'Hanya versi RAB berstatus draft yang dapat dihapus';
    end if;
    return old;
  end if;
end $$;

create trigger trg_boq_versions_guard
  before insert or update or delete on public.boq_versions
  for each row execute function public.guard_boq_version();

-- Bagian dan item hanya boleh diubah selama versinya masih draft
create or replace function public.guard_boq_draft()
returns trigger language plpgsql as $$
declare
  v_id     bigint;
  v_status public.boq_version_status;
begin
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;                                   -- penghapusan berantai
  end if;
  if tg_op = 'UPDATE' and new.version_id <> old.version_id then
    raise exception 'Versi RAB suatu baris tidak dapat dipindahkan';
  end if;

  v_id := case when tg_op = 'DELETE' then old.version_id else new.version_id end;
  select status into v_status from public.boq_versions where id = v_id;

  if v_status is distinct from 'draft'::public.boq_version_status then
    raise exception 'RAB berstatus % dikunci. Buat addendum untuk mengubah RAB.', coalesce(v_status::text, 'tidak ada')
      using errcode = '55000';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger trg_boq_sections_guard
  before insert or update or delete on public.boq_sections
  for each row execute function public.guard_boq_draft();
create trigger trg_boq_items_guard
  before insert or update or delete on public.boq_items
  for each row execute function public.guard_boq_draft();

-- Audit
create trigger aud_boq_versions after insert or update or delete on public.boq_versions for each row execute function public.log_audit();
create trigger aud_boq_sections after insert or update or delete on public.boq_sections for each row execute function public.log_audit();
create trigger aud_boq_items    after insert or update or delete on public.boq_items    for each row execute function public.log_audit();

-- ---------- 3. VIEW: BOBOT DAN TOTAL ---------------------------------
-- bobot = nilai item / total nilai versi x 100 (total sebelum PPN)
create or replace view public.v_boq_item_weights with (security_invoker = true) as
select
  i.id as item_id, i.version_id, i.section_id, i.kode, i.uraian, i.kategori,
  i.satuan, i.volume, i.harga_satuan, i.nilai,
  case when sum(i.nilai) over w > 0 then i.nilai / sum(i.nilai) over w * 100 else 0 end as bobot
from public.boq_items i
window w as (partition by i.version_id);

create or replace view public.v_boq_version_totals with (security_invoker = true) as
select
  v.id as version_id, v.project_id, v.version_no, v.jenis, v.status, v.tgl_berlaku,
  coalesce(sum(i.nilai), 0)                                          as total_nilai,        -- sebelum PPN
  count(i.id)                                                        as jumlah_item,
  p.ppn_rate,
  round(coalesce(sum(i.nilai), 0) * p.ppn_rate / 100, 2)             as nilai_ppn,
  round(coalesce(sum(i.nilai), 0) * (1 + p.ppn_rate / 100), 2)       as total_dengan_ppn,
  p.nilai_kontrak,
  coalesce(sum(i.nilai), 0) - p.nilai_kontrak                        as selisih_vs_kontrak
from public.boq_versions v
join public.projects p on p.id = v.project_id
left join public.boq_items i on i.version_id = v.id
group by v.id, p.id;

-- ---------- 4. FUNGSI: ADDENDUM DAN AKTIVASI -------------------------
-- Membuat draft addendum dengan menyalin RAB aktif (bagian + item).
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

    insert into public.boq_items (version_id, section_id, kode, uraian, kategori, satuan, volume, harga_satuan, urutan)
    select v_new, v_sec, kode, uraian, kategori, satuan, volume, harga_satuan, urutan
      from public.boq_items where section_id = s.id;
  end loop;

  return v_new;
end $$;

-- Mengaktifkan versi draft; versi aktif sebelumnya otomatis diarsipkan.
create or replace function public.fn_activate_boq_version(p_version_id bigint)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v       public.boq_versions;
  v_total numeric;
begin
  if not public.app_can_write() then
    raise exception 'Tidak berwenang mengaktifkan RAB' using errcode = '42501';
  end if;

  select * into v from public.boq_versions where id = p_version_id for update;
  if not found then
    raise exception 'Versi RAB tidak ditemukan';
  end if;
  if v.status <> 'draft' then
    raise exception 'Hanya versi draft yang dapat diaktifkan';
  end if;

  select coalesce(sum(nilai), 0) into v_total from public.boq_items where version_id = p_version_id;
  if v_total <= 0 then
    raise exception 'Total nilai RAB harus lebih dari 0 sebelum diaktifkan';
  end if;

  perform set_config('app.boq_status_change', 'on', true);
  update public.boq_versions set status = 'arsip' where project_id = v.project_id and status = 'aktif';
  update public.boq_versions set status = 'aktif' where id = p_version_id;
  perform set_config('app.boq_status_change', 'off', true);
end $$;

revoke execute on function public.fn_create_addendum(bigint, public.boq_version_type, text, date) from public, anon;
revoke execute on function public.fn_activate_boq_version(bigint) from public, anon;
grant  execute on function public.fn_create_addendum(bigint, public.boq_version_type, text, date) to authenticated;
grant  execute on function public.fn_activate_boq_version(bigint) to authenticated;

-- ---------- 5. RLS ---------------------------------------------------
alter table public.boq_versions enable row level security;
alter table public.boq_sections enable row level security;
alter table public.boq_items    enable row level security;

do $$
declare t text;
begin
  foreach t in array array['boq_versions', 'boq_sections', 'boq_items'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.app_is_active())', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.app_can_write())', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.app_can_write()) with check (public.app_can_write())', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.app_can_write())', t || '_delete', t);
  end loop;
end $$;

revoke all on public.boq_versions, public.boq_sections, public.boq_items,
              public.v_boq_item_weights, public.v_boq_version_totals from anon;
