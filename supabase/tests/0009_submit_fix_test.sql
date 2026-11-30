-- =====================================================================
-- 0009_submit_fix_test.sql  —  uji perbaikan fn_submit_progress_report
-- Jalankan dengan role postgres (tab BARU). Hasil benar: galat berawalan "LULUS" (data uji dibatalkan).
-- =====================================================================
do $$
declare
  v_admin uuid; v_p bigint; v_ver bigint; v_sec bigint; v_ka uuid; v_kb uuid; v_r0 bigint; v_r1 bigint; v_n numeric; v_c text; v_ok boolean;
  w0 date := date_trunc('week', current_date)::date - 7;
  w1 date := date_trunc('week', current_date)::date;
  v_upd timestamptz;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);

  insert into public.projects (kode, nama, tgl_mulai, target_selesai) values ('UJI-9', 'Uji 9', w0 - 14, w1 + 60) returning id into v_p;
  insert into public.boq_versions (project_id, jenis) values (v_p, 'awal') returning id into v_ver;
  insert into public.boq_sections (version_id, nomor, nama) values (v_ver, 'I', 'X') returning id into v_sec;
  insert into public.boq_items (version_id, section_id, kode, uraian, volume, harga_satuan) values (v_ver, v_sec, 'I.1', 'A', 1, 2500), (v_ver, v_sec, 'I.2', 'B', 1, 7500);   -- 25% / 75%
  perform public.fn_activate_boq_version(v_ver);
  select item_key into v_ka from public.boq_items where version_id = v_ver and kode = 'I.1';
  select item_key into v_kb from public.boq_items where version_id = v_ver and kode = 'I.2';

  -- minggu lalu: A=40, B=20
  v_r0 := public.fn_submit_progress_report(v_p, w0, jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 40), jsonb_build_object('item_key', v_kb, 'percent', 20)));
  -- minggu ini: baru, hanya A=50 (B diwarisi 20)
  v_r1 := public.fn_submit_progress_report(v_p, w1, jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 50, 'catatan', 'lembur')));
  select updated_at into v_upd from public.progress_reports where id = v_r1;

  -- 1. Perbarui laporan yang sudah ada dengan HANYA item B: A harus tetap 50 (bukan kembali ke 40 minggu lalu)
  perform public.fn_submit_progress_report(v_p, w1, jsonb_build_array(jsonb_build_object('item_key', v_kb, 'percent', 30)), null, v_upd);
  select percent_complete into v_n from public.progress_items where report_id = v_r1 and item_key = v_ka;
  if v_n <> 50 then raise exception 'GAGAL: item yang tidak dikirim kembali ke % (seharusnya tetap 50)', v_n; end if;
  select reported_progress into v_n from public.progress_reports where id = v_r1;
  if round(v_n, 4) <> 35 then raise exception 'GAGAL: progres = % (seharusnya 25%%x50 + 75%%x30 = 35)', v_n; end if;

  -- 2. Catatan item yang tidak dikirim dipertahankan
  select catatan into v_c from public.progress_items where report_id = v_r1 and item_key = v_ka;
  if v_c is distinct from 'lembur' then raise exception 'GAGAL: catatan item hilang (%)', v_c; end if;

  -- 3. Penurunan di bawah minggu lalu tetap butuh catatan, tetapi tidak diminta ulang untuk item yang persennya tidak berubah
  select updated_at into v_upd from public.progress_reports where id = v_r1;
  v_ok := false;
  begin perform public.fn_submit_progress_report(v_p, w1, jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 30)), null, v_upd);
  exception when others then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: penurunan A (50 -> 30, di bawah minggu lalu 40) tanpa catatan seharusnya ditolak'; end if;
  perform public.fn_submit_progress_report(v_p, w1, jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 30, 'catatan', 'koreksi opname')), null, v_upd);
  select updated_at into v_upd from public.progress_reports where id = v_r1;
  -- kirim ulang item A dengan persen yang SAMA (30) tanpa catatan: tidak boleh ditolak lagi
  perform public.fn_submit_progress_report(v_p, w1, jsonb_build_array(jsonb_build_object('item_key', v_ka, 'percent', 30)), null, v_upd);
  select catatan into v_c from public.progress_items where report_id = v_r1 and item_key = v_ka;
  if v_c is distinct from 'koreksi opname' then raise exception 'GAGAL: catatan penurunan tidak dipertahankan (%)', v_c; end if;

  -- 4. Laporan baru (tanpa laporan existing) tetap mewarisi minggu lalu
  select percent_complete into v_n from public.progress_items where report_id = v_r0 and item_key = v_kb;
  if v_n <> 20 then raise exception 'GAGAL: laporan minggu lalu berubah (%)', v_n; end if;

  raise exception 'LULUS: perbaikan fn_submit_progress_report berhasil (data uji dibatalkan otomatis)';
end $$;
