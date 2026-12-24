-- =====================================================================
-- 0017_timezone_wib_test.sql  —  uji bawaan tanggal WIB dan zona waktu database
-- Jalankan dengan role postgres (tab BARU). Hasil benar: galat berawalan "LULUS".
-- =====================================================================
do $$
declare
  v_admin uuid; p bigint; t date; wib date; ok boolean;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);

  -- tanggal bawaan catatan tidak bergantung pada zona waktu sesi (sesi UTC tetap memberi tanggal WIB)
  perform set_config('timezone', 'UTC', true);
  insert into public.projects (kode, nama, lifecycle_status, nilai_kontrak) values ('UJI17-1', 'Zona', 'in_progress', 1) returning id into p;
  insert into public.field_notes (project_id, jenis, judul) values (p, 'catatan', 'uji') returning tanggal into t;
  wib := (now() at time zone 'Asia/Jakarta')::date;
  if t <> wib then raise exception 'GAGAL: tanggal catatan % bukan tanggal WIB %', t, wib; end if;
  insert into public.boq_versions (project_id, jenis) values (p, 'awal') returning tgl_berlaku into t;
  if t <> wib then raise exception 'GAGAL: tgl_berlaku % bukan tanggal WIB %', t, wib; end if;

  -- zona waktu database sudah diatur (berlaku untuk sesi baru)
  select exists (select 1 from pg_db_role_setting s join pg_database d on d.oid = s.setdatabase
                  where d.datname = current_database() and s.setrole = 0 and exists (select 1 from unnest(s.setconfig) c where c ilike 'timezone=Asia/Jakarta')) into ok;
  if not ok then raise exception 'GAGAL: zona waktu database belum Asia/Jakarta'; end if;
  raise exception 'LULUS: bawaan tanggal WIB dan zona waktu database sudah benar (data uji dibatalkan otomatis)';
end $$;
