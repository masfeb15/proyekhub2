-- =====================================================================
-- 0006_storage_test.sql  —  uji otomatis langkah F
-- Jalankan di SQL Editor dengan role postgres (tab BARU).
-- Hasil yang benar: pesan galat yang diawali "LULUS" (data uji dibatalkan otomatis,
-- termasuk perubahan sementara pada role akunmu di dalam uji ini).
-- Jika diawali "GAGAL", kirim pesannya ke saya.
-- Catatan: uji ini memeriksa kebijakan akses dan validasi jalur. Unggah foto sungguhan
-- lewat Storage API diuji nanti bersama aplikasinya (Tahap 4).
-- =====================================================================
do $$
declare
  v_admin  uuid;
  v_p1 bigint; v_p2 bigint;
  v_ok     boolean;
  v_n      integer;
  v_path   text;
  v_bad    text;
  v_obj    uuid;
  v_u1     text := gen_random_uuid()::text;
  v_u2     text := gen_random_uuid()::text;
  v_cnt    bigint;
  b        record;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  if v_admin is null then raise exception 'GAGAL: tidak ada admin aktif'; end if;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);

  -- Supabase menolak DELETE langsung pada storage.objects kecuali diizinkan; hanya berlaku di transaksi uji ini.
  perform set_config('storage.allow_delete_query', 'true', true);

  -- 1. Bucket privat dengan batas yang benar
  select * into b from storage.buckets where id = 'project-photos';
  if not found then raise exception 'GAGAL: bucket project-photos tidak ada'; end if;
  if b.public or b.file_size_limit <> 10485760
     or b.allowed_mime_types is distinct from array['image/jpeg', 'image/png', 'image/webp'] then
    raise exception 'GAGAL: konfigurasi bucket salah (public=%, limit=%, mime=%)', b.public, b.file_size_limit, b.allowed_mime_types;
  end if;

  insert into public.projects (kode, nama, tgl_mulai, target_selesai) values ('UJI-F1', 'Proyek Uji F1', current_date, current_date + 30) returning id into v_p1;
  insert into public.projects (kode, nama, tgl_mulai, target_selesai) values ('UJI-F2', 'Proyek Uji F2', current_date, current_date + 30) returning id into v_p2;
  v_path := 'proyek/' || v_p1 || '/2026-11/' || v_u1 || '.jpg';

  -- 2. Validasi jalur
  if not public.fn_photo_path_ok(v_path) then raise exception 'GAGAL: jalur benar ditolak'; end if;
  foreach v_bad in array array[
      'proyek/' || v_p1 || '/2026-13/' || v_u1 || '.jpg',        -- bulan tidak valid
      'proyek/' || v_p1 || '/2026-11/' || v_u1 || '.gif',        -- ekstensi tidak diizinkan
      'proyek/' || v_p1 || '/2026-11/foto.jpg',                  -- bukan uuid
      'foto/' || v_p1 || '/2026-11/' || v_u1 || '.jpg',          -- awalan salah
      'proyek/999999999/2026-11/' || v_u1 || '.jpg'              -- proyek tidak ada
  ] loop
    if public.fn_photo_path_ok(v_bad) then raise exception 'GAGAL: jalur salah diterima: %', v_bad; end if;
  end loop;

  -- 3. Admin: unggah berhasil; jalur salah ditolak oleh kebijakan
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner_id) values ('project-photos', v_path, v_admin::text);
  v_ok := false;
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('project-photos', 'proyek/' || v_p1 || '/2026-11/' || v_u2 || '.gif', v_admin::text);
  exception when others then v_ok := true; end;
  reset role;
  if not v_ok then raise exception 'GAGAL: kebijakan menerima jalur/ekstensi salah'; end if;

  -- 4. Metadata lampiran: jalur harus cocok dengan proyek
  insert into public.attachments (project_id, storage_path, mime_type, ukuran_bytes) values (v_p1, v_path, 'image/jpeg', 200000);
  v_ok := false;
  begin
    insert into public.attachments (project_id, storage_path, ukuran_bytes) values (v_p2, v_path || 'x', 1000);
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: lampiran dengan jalur tidak valid diterima'; end if;
  v_ok := false;
  begin
    insert into public.attachments (project_id, storage_path, ukuran_bytes)
    values (v_p2, 'proyek/' || v_p1 || '/2026-11/' || v_u2 || '.png', 1000);   -- id proyek di jalur berbeda
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: lampiran dengan id proyek berbeda dari jalur diterima'; end if;
  v_ok := false;
  begin
    insert into public.attachments (project_id, storage_path, mime_type, ukuran_bytes)
    values (v_p1, 'proyek/' || v_p1 || '/2026-11/' || v_u2 || '.png', 'application/pdf', 1000);
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: mime selain gambar diterima'; end if;

  -- 5. Berkas yatim: objek tanpa lampiran muncul, yang sudah tercatat tidak muncul
  insert into storage.objects (bucket_id, name, owner_id) values ('project-photos', 'proyek/' || v_p1 || '/2026-11/' || v_u2 || '.png', v_admin::text);
  select count(*) into v_n from public.v_storage_orphans where storage_path = v_path;
  if v_n <> 0 then raise exception 'GAGAL: berkas bermetadata dianggap yatim'; end if;
  select count(*) into v_n from public.v_storage_orphans where storage_path like '%' || v_u2 || '.png';
  if v_n <> 1 then raise exception 'GAGAL: berkas tanpa metadata tidak terdeteksi yatim'; end if;

  -- 6. Peran Viewer: boleh melihat, tidak boleh unggah, tidak boleh hapus
  update public.profiles set role = 'viewer' where id = v_admin;
  set local role authenticated;
  select count(*) into v_cnt from storage.objects where bucket_id = 'project-photos';
  if v_cnt < 2 then reset role; raise exception 'GAGAL: viewer tidak bisa melihat berkas (%)', v_cnt; end if;
  v_ok := false;
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('project-photos', 'proyek/' || v_p1 || '/2026-11/' || gen_random_uuid()::text || '.jpg', v_admin::text);
  exception when others then v_ok := true; end;
  if not v_ok then reset role; raise exception 'GAGAL: viewer bisa mengunggah'; end if;
  delete from storage.objects where bucket_id = 'project-photos' and name = v_path;
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 0 then raise exception 'GAGAL: viewer bisa menghapus berkas'; end if;

  -- 7. Controller: hanya boleh menghapus berkas miliknya
  update public.profiles set role = 'controller' where id = v_admin;
  set local role authenticated;
  update storage.objects set name = name || 'x' where bucket_id = 'project-photos' and name = v_path;   -- tidak ada kebijakan UPDATE
  get diagnostics v_n = row_count;
  if v_n <> 0 then reset role; raise exception 'GAGAL: berkas dapat diubah'; end if;
  reset role;   -- ganti pemilik lewat role postgres (peran biasa tidak punya kebijakan UPDATE)
  update storage.objects set owner_id = gen_random_uuid()::text where bucket_id = 'project-photos' and name like '%' || v_u2 || '.png';
  set local role authenticated;
  delete from storage.objects where bucket_id = 'project-photos' and name like '%' || v_u2 || '.png';   -- milik orang lain
  get diagnostics v_n = row_count;
  if v_n <> 0 then reset role; raise exception 'GAGAL: controller menghapus berkas milik orang lain'; end if;
  delete from storage.objects where bucket_id = 'project-photos' and name = v_path;                     -- milik sendiri
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 1 then raise exception 'GAGAL: controller tidak bisa menghapus berkas miliknya (%)', v_n; end if;

  -- 8. Admin boleh menghapus berkas siapa pun
  update public.profiles set role = 'admin' where id = v_admin;
  set local role authenticated;
  delete from storage.objects where bucket_id = 'project-photos' and name like '%' || v_u2 || '.png';
  get diagnostics v_n = row_count;
  reset role;
  if v_n <> 1 then raise exception 'GAGAL: admin tidak bisa menghapus berkas milik orang lain (%)', v_n; end if;

  raise exception 'LULUS: semua pemeriksaan langkah F berhasil (data uji dibatalkan otomatis)';
end $$;
