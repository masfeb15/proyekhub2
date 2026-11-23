-- =====================================================================
-- 0006_storage.sql  —  Project Controller (Tahap 3, langkah F)
-- Isi: bucket foto privat, kebijakan akses Storage, validasi jalur berkas pada
--      metadata lampiran, dan view berkas yatim.
-- Prasyarat: 0001-0005 sudah berhasil dijalankan.
--
-- Aturan
--   * Jalur berkas : proyek/<id proyek>/<tahun-bulan>/<uuid>.<jpg|jpeg|png|webp>
--   * Maksimal 10 MB per berkas; hanya image/jpeg, image/png, image/webp.
--   * Bucket PRIVAT: foto dibuka lewat tautan bertanda tangan sementara (signed URL).
--   * Lihat: pengguna aktif. Unggah: admin/controller. Ubah: tidak ada (berkas tidak
--     dapat ditimpa). Hapus: admin, atau pengunggahnya (admin/controller).
-- =====================================================================

-- ---------- 1. BUCKET ------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('project-photos', 'project-photos', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- ---------- 2. VALIDASI JALUR ----------------------------------------
-- Benar jika polanya sesuai dan proyek yang disebut memang ada.
create or replace function public.fn_photo_path_ok(p_name text)
returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_name ~ '^proyek/[0-9]{1,18}/[0-9]{4}-(0[1-9]|1[0-2])/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
    then exists (select 1 from public.projects where id = split_part(p_name, '/', 2)::bigint)
    else false
  end
$$;

-- ---------- 3. KEBIJAKAN STORAGE -------------------------------------
-- (RLS pada storage.objects sudah aktif secara bawaan di Supabase.)
drop policy if exists photos_select on storage.objects;
drop policy if exists photos_insert on storage.objects;
drop policy if exists photos_delete on storage.objects;

create policy photos_select on storage.objects for select to authenticated
  using (bucket_id = 'project-photos' and public.app_is_active());

create policy photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-photos' and public.app_can_write() and public.fn_photo_path_ok(name));

create policy photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'project-photos'
         and (public.app_is_admin()
              or (public.app_can_write() and coalesce(owner_id, owner::text) = auth.uid()::text)));
-- Sengaja tidak ada kebijakan UPDATE: berkas yang sudah diunggah tidak dapat diganti.

-- ---------- 4. METADATA LAMPIRAN HARUS SESUAI JALUR ------------------
-- storage_path wajib berpola benar dan id proyek di jalur harus sama dengan project_id.
alter table public.attachments add constraint chk_att_path check (
  storage_path ~ '^proyek/[0-9]{1,18}/[0-9]{4}-(0[1-9]|1[0-2])/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
  and split_part(storage_path, '/', 2) = project_id::text
);
alter table public.attachments add constraint chk_att_mime check (
  mime_type is null or mime_type in ('image/jpeg', 'image/png', 'image/webp')
);

-- ---------- 5. BERKAS YATIM ------------------------------------------
-- Berkas di bucket yang tidak punya baris lampiran (mis. unggahan berhasil tetapi pencatatan
-- metadata gagal, atau lampiran sudah dihapus). Pembersihan dilakukan lewat Storage API
-- (bukan SQL) agar berkas fisiknya ikut terhapus; kriteria umur dipilih oleh pemanggil.
create or replace view public.v_storage_orphans with (security_invoker = true) as
select o.id as object_id, o.name as storage_path, o.created_at,
       round(extract(epoch from (now() - o.created_at)) / 3600, 1) as umur_jam
from storage.objects o
left join public.attachments a on a.storage_path = o.name
where o.bucket_id = 'project-photos' and a.id is null;

revoke all on public.v_storage_orphans from anon;
revoke execute on function public.fn_photo_path_ok(text) from public, anon;
grant  execute on function public.fn_photo_path_ok(text) to authenticated;
