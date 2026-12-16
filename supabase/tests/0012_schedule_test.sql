-- =====================================================================
-- 0012_schedule_test.sql  —  uji fn_generate_activities dan status jadwal (Tonggak 4B)
-- Jalankan dengan role postgres (tab BARU). Hasil benar: galat berawalan "LULUS" (data uji dibatalkan).
-- =====================================================================
do $$
declare
  v_admin uuid; v_viewer uuid; p bigint; p2 bigint; p3 bigint; ver bigint; s1 bigint; s2 bigint; s3 bigint; s4 bigint; n integer; ok boolean;
  d0 date := current_date - 40;   -- mulai 40 hari lalu, 100 hari -> selesai 59 hari lagi
  r record; prev_end date; cnt integer;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);

  insert into public.projects (kode, nama, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak)
  values ('UJI12-1', 'Jadwal', 'in_progress', d0, d0 + 99, 1000000) returning id into p;

  -- sebelum ada RAB aktif
  ok := false; begin perform public.fn_generate_activities(p); exception when others then ok := sqlerrm like '%RAB aktif belum ada%'; end;
  if not ok then raise exception 'GAGAL: tanpa RAB aktif seharusnya ditolak dengan pesan jelas'; end if;

  -- RAB: bagian I (bobot 50), II (30), III (20), IV (tanpa item)
  insert into public.boq_versions (project_id, jenis) values (p, 'awal') returning id into ver;
  insert into public.boq_sections (version_id, nomor, nama, kategori, urutan) values (ver, 'I', 'GAS MEDIS', 'medical_gas', 1) returning id into s1;
  insert into public.boq_sections (version_id, nomor, nama, kategori, urutan) values (ver, 'II', 'AIR BERSIH', 'plumbing', 2) returning id into s2;
  insert into public.boq_sections (version_id, nomor, nama, kategori, urutan) values (ver, 'III', 'LISTRIK', 'electrical', 3) returning id into s3;
  insert into public.boq_sections (version_id, nomor, nama, kategori, urutan) values (ver, 'IV', 'KOSONG', 'other', 4) returning id into s4;
  insert into public.boq_items (version_id, section_id, kode, uraian, volume, harga_satuan) values
    (ver, s1, 'I.1', 'a', 1, 500), (ver, s2, 'II.1', 'b', 1, 300), (ver, s3, 'III.1', 'c', 1, 200);
  perform public.fn_activate_boq_version(ver);

  n := public.fn_generate_activities(p);
  if n <> 4 then raise exception 'GAGAL: jumlah aktivitas = % (seharusnya 4)', n; end if;

  -- berurutan, tanpa celah/tumpang tindih, menutup seluruh periode
  prev_end := null; cnt := 0;
  for r in select * from public.activities where project_id = p order by urutan loop
    cnt := cnt + 1;
    if cnt = 1 and r.rencana_mulai <> d0 then raise exception 'GAGAL: aktivitas pertama mulai % (seharusnya %)', r.rencana_mulai, d0; end if;
    if prev_end is not null and r.rencana_mulai > prev_end + 1 then raise exception 'GAGAL: celah pada % (selesai sebelumnya %, mulai %)', r.nama, prev_end, r.rencana_mulai; end if;
    if prev_end is not null and cnt <= 3 and r.rencana_mulai <> prev_end + 1 then raise exception 'GAGAL: bagian % tidak berurutan tepat (selesai sebelumnya %, mulai %)', r.nama, prev_end, r.rencana_mulai; end if;
    if r.rencana_selesai < r.rencana_mulai then raise exception 'GAGAL: selesai < mulai pada %', r.nama; end if;
    prev_end := r.rencana_selesai;
  end loop;
  if prev_end <> d0 + 99 then raise exception 'GAGAL: aktivitas terakhir selesai % (seharusnya %)', prev_end, d0 + 99; end if;

  -- lama sebanding bobot: I (50) ~ 50 hari, II (30) ~ 30 hari, III (20) ~ 20 hari (IV kecil, ikut sisa)
  select rencana_selesai - rencana_mulai + 1 into cnt from public.activities where project_id = p and nama like 'I. %';
  if cnt < 45 or cnt > 52 then raise exception 'GAGAL: lama bagian I = % hari (kira-kira 50)', cnt; end if;
  select rencana_selesai - rencana_mulai + 1 into cnt from public.activities where project_id = p and nama like 'III. %';
  if cnt < 17 or cnt > 22 then raise exception 'GAGAL: lama bagian III = % hari (kira-kira 20)', cnt; end if;

  -- kategori ikut bagian; nama memuat nomor
  if not exists (select 1 from public.activities where project_id = p and nama = 'I. GAS MEDIS' and kategori = 'medical_gas') then raise exception 'GAGAL: kategori/nama aktivitas'; end if;

  -- dipanggil kedua kali ditolak
  ok := false; begin perform public.fn_generate_activities(p); exception when others then ok := sqlerrm like '%sudah berisi aktivitas%'; end;
  if not ok then raise exception 'GAGAL: pemanggilan kedua seharusnya ditolak'; end if;

  -- tanpa tanggal
  insert into public.projects (kode, nama, lifecycle_status, nilai_kontrak) values ('UJI12-2', 'Tanpa tanggal', 'in_progress', 1) returning id into p2;
  ok := false; begin perform public.fn_generate_activities(p2); exception when others then ok := sqlerrm like '%tanggal mulai dan target selesai%'; end;
  if not ok then raise exception 'GAGAL: proyek tanpa tanggal seharusnya ditolak'; end if;

  -- proyek berumur 1 hari dengan 4 bagian: tetap valid (selesai >= mulai)
  insert into public.projects (kode, nama, lifecycle_status, tgl_mulai, target_selesai, nilai_kontrak) values ('UJI12-3', 'Satu hari', 'in_progress', d0, d0, 1) returning id into p3;
  insert into public.boq_versions (project_id, jenis) values (p3, 'awal') returning id into ver;
  insert into public.boq_sections (version_id, nomor, nama, urutan) values (ver, 'I', 'A', 1) returning id into s1;
  insert into public.boq_sections (version_id, nomor, nama, urutan) values (ver, 'II', 'B', 2) returning id into s2;
  insert into public.boq_items (version_id, section_id, kode, uraian, volume, harga_satuan) values (ver, s1, 'I.1', 'a', 1, 10), (ver, s2, 'II.1', 'b', 1, 10);
  perform public.fn_activate_boq_version(ver);
  n := public.fn_generate_activities(p3);
  if n <> 2 or exists (select 1 from public.activities where project_id = p3 and (rencana_selesai < rencana_mulai or rencana_mulai < d0 or rencana_selesai > d0)) then
    raise exception 'GAGAL: proyek satu hari menghasilkan jadwal tidak valid';
  end if;

  -- status aktivitas (view): aktivitas pertama berlangsung kini; II/III belum mulai atau terlambat sesuai tanggal
  update public.activities set aktual_mulai = d0, persen_selesai = 10 where project_id = p and nama like 'I. %';
  select status into r from public.v_activity_status where project_id = p and nama like 'I. %';
  -- bagian I direncanakan 50 hari dan sudah 40 hari berjalan (80% rencana) tetapi baru 10%: berpotensi terlambat
  if r.status <> 'berpotensi_terlambat' then raise exception 'GAGAL: status bagian I = % (seharusnya berpotensi_terlambat)', r.status; end if;
  update public.activities set persen_selesai = 100, aktual_selesai = current_date where project_id = p and nama like 'I. %';
  select status into r from public.v_activity_status where project_id = p and nama like 'I. %';
  if r.status <> 'selesai' then raise exception 'GAGAL: status selesai = %', r.status; end if;

  -- viewer tidak boleh membuat jadwal
  select id into v_viewer from public.profiles where role = 'viewer' and is_active limit 1;
  if v_viewer is not null then
    perform set_config('request.jwt.claim.sub', v_viewer::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_viewer)::text, true);
    ok := false; begin perform public.fn_generate_activities(p3); exception when others then ok := sqlstate = '42501'; end;
    if not ok then raise exception 'GAGAL: viewer seharusnya ditolak membuat jadwal'; end if;
  end if;

  raise exception 'LULUS: fn_generate_activities dan status jadwal berhasil (data uji dibatalkan otomatis)';
end $$;
