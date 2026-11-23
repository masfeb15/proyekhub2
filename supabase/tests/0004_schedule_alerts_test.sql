-- =====================================================================
-- 0004_schedule_alerts_test.sql  —  uji otomatis langkah D
-- Jalankan di SQL Editor dengan role postgres (tab BARU).
-- Hasil yang benar: pesan galat yang diawali "LULUS" (data uji dibatalkan otomatis).
-- Jika diawali "GAGAL", kirim pesannya ke saya.
-- =====================================================================
do $$
declare
  v_admin   uuid;
  v_p1 bigint; v_p2 bigint;
  v_note    bigint;
  v_rule    bigint;
  v_alert   bigint;
  v_s       text;
  v_n       integer;
  v_t       timestamptz;
  v_ok      boolean;
  v_uid     uuid;
  d         date := current_date;
begin
  select id into v_admin from public.profiles where role = 'admin' and is_active limit 1;
  if v_admin is null then raise exception 'GAGAL: tidak ada admin aktif'; end if;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin)::text, true);

  insert into public.projects (kode, nama, tgl_mulai, target_selesai)
  values ('UJI-D1', 'Proyek Uji D1', d - 30, d + 60) returning id into v_p1;
  insert into public.projects (kode, nama, tgl_mulai, target_selesai)
  values ('UJI-D2', 'Proyek Uji D2', d - 30, d + 60) returning id into v_p2;

  -- 1. Status aktivitas
  insert into public.activities (project_id, nama, rencana_mulai, rencana_selesai, aktual_mulai, aktual_selesai, persen_selesai) values
    (v_p1, 'A terlambat',      d - 10, d - 5, null,   null,  0),
    (v_p1, 'B berpotensi',     d - 2,  d + 8, d - 2,  null,  0),
    (v_p1, 'C berjalan',       d - 2,  d + 8, d - 2,  null,  40),
    (v_p1, 'D belum mulai',    d + 5,  d + 10, null,  null,  0),
    (v_p1, 'E selesai',        d - 20, d - 10, d - 20, d - 11, 100);
  for v_s in select unnest(array['A terlambat=terlambat','B berpotensi=berpotensi_terlambat','C berjalan=berjalan','D belum mulai=belum_mulai','E selesai=selesai']) loop
    select count(*) into v_n from public.v_activity_status
     where project_id = v_p1 and nama = split_part(v_s, '=', 1) and status = split_part(v_s, '=', 2);
    if v_n <> 1 then raise exception 'GAGAL: status aktivitas "%" salah', v_s; end if;
  end loop;

  -- 2. Aturan data aktivitas
  v_ok := false;
  begin insert into public.activities (project_id, nama, rencana_mulai, rencana_selesai) values (v_p1, 'x', d, d - 1);
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: rencana selesai sebelum mulai diterima'; end if;
  v_ok := false;
  begin insert into public.activities (project_id, nama, rencana_mulai, rencana_selesai, persen_selesai) values (v_p1, 'x', d, d + 1, 30);
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: persen > 0 tanpa tanggal mulai aktual diterima'; end if;
  v_ok := false;
  begin insert into public.activities (project_id, nama, rencana_mulai, rencana_selesai, aktual_mulai, aktual_selesai, persen_selesai)
        values (v_p1, 'x', d - 5, d, d - 5, d, 80);
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: aktual selesai dengan persen < 100 diterima'; end if;

  -- 3. Milestone
  insert into public.milestones (project_id, nama, tanggal, tercapai, tgl_tercapai) values
    (v_p1, 'M1', d - 3, true, d - 4), (v_p1, 'M2', d - 3, false, null), (v_p1, 'M3', d + 3, false, null);
  select count(*) into v_n from public.v_milestone_status where project_id = v_p1 and
    ((nama = 'M1' and status = 'tercapai') or (nama = 'M2' and status = 'terlambat') or (nama = 'M3' and status = 'akan_datang'));
  if v_n <> 3 then raise exception 'GAGAL: status milestone salah (% dari 3 benar)', v_n; end if;

  -- 4. Catatan dan kendala
  insert into public.field_notes (project_id, jenis, judul) values (v_p1, 'kendala', 'Pasokan pipa tertunda') returning id into v_note;
  select prioritas::text || '/' || status::text into v_s from public.field_notes where id = v_note;
  if v_s <> 'sedang/terbuka' then raise exception 'GAGAL: default kendala = % (seharusnya sedang/terbuka)', v_s; end if;

  v_ok := false;
  begin insert into public.field_notes (project_id, jenis, judul, prioritas) values (v_p1, 'catatan', 'x', 'tinggi');
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: catatan dengan prioritas diterima'; end if;

  select count(*) into v_n from public.v_open_issues where note_id = v_note;
  if v_n <> 1 then raise exception 'GAGAL: kendala terbuka tidak muncul di v_open_issues'; end if;
  update public.field_notes set status = 'selesai' where id = v_note;
  select selesai_pada into v_t from public.field_notes where id = v_note;
  if v_t is null then raise exception 'GAGAL: selesai_pada tidak terisi'; end if;
  select count(*) into v_n from public.v_open_issues where note_id = v_note;
  if v_n <> 0 then raise exception 'GAGAL: kendala selesai masih muncul di v_open_issues'; end if;
  update public.field_notes set status = 'ditangani' where id = v_note;
  select selesai_pada into v_t from public.field_notes where id = v_note;
  if v_t is not null then raise exception 'GAGAL: selesai_pada tidak dikosongkan saat dibuka lagi'; end if;

  -- 5. Lampiran: harus satu proyek dengan catatan, batas ukuran 10 MB
  insert into public.attachments (project_id, note_id, storage_path, mime_type, ukuran_bytes)
  values (v_p1, v_note, 'proyek/' || v_p1 || '/2026-11/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1.jpg', 'image/jpeg', 350000);
  v_ok := false;
  begin insert into public.attachments (project_id, note_id, storage_path, ukuran_bytes) values (v_p2, v_note, 'proyek/' || v_p2 || '/2026-11/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2.jpg', 1000);
  exception when foreign_key_violation then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: lampiran lintas proyek diterima'; end if;
  v_ok := false;
  begin insert into public.attachments (project_id, storage_path, ukuran_bytes) values (v_p1, 'proyek/' || v_p1 || '/2026-11/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3.jpg', 20000000);
  exception when check_violation then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: lampiran 20 MB diterima'; end if;
  delete from public.field_notes where id = v_note;
  select count(*) into v_n from public.attachments where storage_path = 'proyek/' || v_p1 || '/2026-11/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1.jpg';
  if v_n <> 0 then raise exception 'GAGAL: lampiran tidak ikut terhapus bersama catatannya'; end if;

  -- 6. Aturan alert: 6 aturan, parameter diambil dari ambang lama, pengaturan lama dihapus
  select count(*) into v_n from public.alert_rules;
  if v_n <> 6 then raise exception 'GAGAL: jumlah aturan alert % (seharusnya 6)', v_n; end if;
  if (select (parameter ->> 'warning')::numeric from public.alert_rules where kode = 'DEVIASI_NEGATIF') <> -5
     or (select (parameter ->> 'critical')::numeric from public.alert_rules where kode = 'DEVIASI_NEGATIF') <> -10
     or (select (parameter ->> 'minggu')::integer from public.alert_rules where kode = 'PROGRES_STAGNAN') <> 3 then
    raise exception 'GAGAL: parameter aturan alert tidak sesuai ambang awal';
  end if;
  if exists (select 1 from public.system_settings where key = 'health_thresholds') then
    raise exception 'GAGAL: health_thresholds seharusnya sudah dihapus';
  end if;

  -- 7. Alert: pengguna hanya boleh menandai "diakui", tidak boleh mengubah kolom lain
  select id into v_rule from public.alert_rules where kode = 'LEWAT_TARGET_SELESAI';
  insert into public.alerts (project_id, rule_id, level, pesan) values (v_p1, v_rule, 'critical', 'uji') returning id into v_alert;
  v_ok := false;
  begin insert into public.alerts (project_id, rule_id, level, pesan) values (v_p1, v_rule, 'critical', 'ganda');
  exception when unique_violation then v_ok := true; end;
  if not v_ok then raise exception 'GAGAL: dua alert aktif untuk aturan yang sama diterima'; end if;

  set local role authenticated;
  update public.alerts set diakui_pada = now() where id = v_alert;
  v_ok := false;
  begin update public.alerts set level = 'warning' where id = v_alert;
  exception when insufficient_privilege then v_ok := true; end;
  reset role;
  if not v_ok then raise exception 'GAGAL: pengguna dapat mengubah level alert'; end if;
  select diakui_oleh into v_uid from public.alerts where id = v_alert;
  if v_uid is distinct from v_admin then raise exception 'GAGAL: diakui_oleh tidak terisi otomatis'; end if;

  raise exception 'LULUS: semua pemeriksaan langkah D berhasil (data uji dibatalkan otomatis)';
end $$;
