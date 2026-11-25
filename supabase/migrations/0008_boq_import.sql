-- =====================================================================
-- 0008_boq_import.sql  —  Project Controller (Tonggak 2B: RAB)
-- Isi: nilai item RAB disimpan sebagaimana tertulis di dokumen (tidak lagi dihitung otomatis dari
--      volume x harga), info berkas pada versi RAB, fungsi impor RAB (ganti isi draf, item_key
--      dipertahankan untuk item yang sama), dan fungsi laporan awal dari progres sistem lama.
-- Prasyarat: 0001-0007 sudah berhasil dijalankan.
-- =====================================================================

-- ---------- 1. SIAPKAN: HAPUS VIEW YANG BERGANTUNG PADA boq_items ----
-- (didefinisikan ulang di bagian 4 dengan isi yang sama, kecuali v_boq_version_totals yang diperluas)
drop view if exists public.v_projects_list;
drop view if exists public.v_alert_candidates;
drop view if exists public.v_project_latest;
drop view if exists public.v_project_deviation;
drop view if exists public.v_progress_by_category;
drop view if exists public.v_project_progress;
drop view if exists public.v_boq_version_totals;
drop view if exists public.v_boq_item_weights;

-- ---------- 2. NILAI ITEM: KOLOM BIASA ------------------------------
-- Total di dokumen RAB kadang berbeda beberapa rupiah dari volume x harga satuan (pembulatan di
-- sumbernya). Agar total RAB sama persis dengan dokumen, nilai disimpan apa adanya. Bila nilai
-- tidak diisi, atau volume/harga diubah tanpa mengubah nilai, nilai dihitung = volume x harga.
alter table public.boq_items disable trigger trg_boq_items_guard;
alter table public.boq_items add column nilai_baru numeric(20, 2);
update public.boq_items set nilai_baru = nilai;
alter table public.boq_items drop column nilai;
alter table public.boq_items rename column nilai_baru to nilai;
alter table public.boq_items alter column nilai set not null;
alter table public.boq_items add constraint chk_boq_nilai check (nilai >= 0);
alter table public.boq_items enable trigger trg_boq_items_guard;

create or replace function public.boq_items_nilai()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.nilai is null then
      new.nilai := round(new.volume * new.harga_satuan, 2);
    end if;
  else
    if new.nilai is not distinct from old.nilai
       and (new.volume is distinct from old.volume or new.harga_satuan is distinct from old.harga_satuan) then
      new.nilai := round(new.volume * new.harga_satuan, 2);
    end if;
  end if;
  return new;
end $$;
create trigger trg_boq_items_nilai before insert or update on public.boq_items
  for each row execute function public.boq_items_nilai();

-- ---------- 3. INFO BERKAS PADA VERSI RAB ----------------------------
alter table public.boq_versions
  add column sumber_berkas  text,
  add column total_dokumen  numeric(20, 2),     -- total yang tertulis di dokumen (untuk pemeriksaan selisih)
  add column diimpor_pada   timestamptz;

-- ---------- 4. VIEW (didefinisikan ulang) ----------------------------
create view public.v_boq_item_weights with (security_invoker = true) as
SELECT id AS item_id,
    version_id,
    section_id,
    kode,
    uraian,
    kategori,
    satuan,
    volume,
    harga_satuan,
    nilai,
        CASE
            WHEN sum(nilai) OVER w > 0::numeric THEN nilai / sum(nilai) OVER w * 100::numeric
            ELSE 0::numeric
        END AS bobot
   FROM boq_items i
  WINDOW w AS (PARTITION BY version_id);

create view public.v_boq_version_totals with (security_invoker = true) as
select
  v.id as version_id, v.project_id, v.version_no, v.jenis, v.status, v.tgl_berlaku,
  coalesce(sum(i.nilai), 0)                                          as total_nilai,        -- sebelum PPN
  count(i.id)                                                        as jumlah_item,
  p.ppn_rate,
  round(coalesce(sum(i.nilai), 0) * p.ppn_rate / 100, 2)             as nilai_ppn,
  round(coalesce(sum(i.nilai), 0) * (1 + p.ppn_rate / 100), 2)       as total_dengan_ppn,
  p.nilai_kontrak,
  coalesce(sum(i.nilai), 0) - p.nilai_kontrak                        as selisih_vs_kontrak,
  v.total_dokumen,
  coalesce(sum(i.nilai), 0) - v.total_dokumen                        as selisih_vs_dokumen,
  v.sumber_berkas, v.alasan, v.diimpor_pada
from public.boq_versions v
join public.projects p on p.id = v.project_id
left join public.boq_items i on i.version_id = v.id
group by v.id, p.id;

create view public.v_project_progress with (security_invoker = true) as
SELECT r.id AS report_id,
    r.project_id,
    r.tanggal_minggu,
    r.boq_version_id,
    r.reported_progress,
    COALESCE(sum(w.bobot * COALESCE(pi.percent_complete, 0::numeric) / 100.0), 0::numeric) AS aktual_kumulatif
   FROM progress_reports r
     JOIN boq_versions av ON av.project_id = r.project_id AND av.status = 'aktif'::boq_version_status
     JOIN boq_items ai ON ai.version_id = av.id
     JOIN v_boq_item_weights w ON w.item_id = ai.id
     LEFT JOIN progress_items pi ON pi.report_id = r.id AND pi.item_key = ai.item_key
  GROUP BY r.id;

create view public.v_progress_by_category with (security_invoker = true) as
SELECT r.id AS report_id,
    r.project_id,
    r.tanggal_minggu,
    ai.kategori,
    sum(w.bobot) AS bobot_kategori,
        CASE
            WHEN sum(w.bobot) > 0::numeric THEN sum(w.bobot * COALESCE(pi.percent_complete, 0::numeric) / 100.0) / sum(w.bobot) * 100::numeric
            ELSE 0::numeric
        END AS progres_kategori,
    sum(w.bobot * COALESCE(pi.percent_complete, 0::numeric) / 100.0) AS kontribusi
   FROM progress_reports r
     JOIN boq_versions av ON av.project_id = r.project_id AND av.status = 'aktif'::boq_version_status
     JOIN boq_items ai ON ai.version_id = av.id
     JOIN v_boq_item_weights w ON w.item_id = ai.id
     LEFT JOIN progress_items pi ON pi.report_id = r.id AND pi.item_key = ai.item_key
  GROUP BY r.id, r.project_id, r.tanggal_minggu, ai.kategori;

create view public.v_project_deviation with (security_invoker = true) as
SELECT p.report_id,
    p.project_id,
    p.tanggal_minggu,
    p.aktual_kumulatif,
    p.reported_progress,
    tg.target_kumulatif,
    p.aktual_kumulatif - tg.target_kumulatif AS deviasi,
    p.aktual_kumulatif - lag(p.aktual_kumulatif) OVER (PARTITION BY p.project_id ORDER BY p.tanggal_minggu) AS kenaikan_mingguan
   FROM v_project_progress p
     LEFT JOIN progress_targets t ON t.project_id = p.project_id AND t.tanggal_minggu = p.tanggal_minggu
     CROSS JOIN LATERAL ( SELECT COALESCE(t.target_kumulatif,
                CASE
                    WHEN p.tanggal_minggu > (( SELECT max(x.tanggal_minggu) AS max
                       FROM progress_targets x
                      WHERE x.project_id = p.project_id)) THEN 100::numeric
                    ELSE NULL::numeric
                END) AS target_kumulatif) tg;

create view public.v_project_latest with (security_invoker = true) as
SELECT DISTINCT ON (project_id) report_id,
    project_id,
    tanggal_minggu,
    aktual_kumulatif,
    reported_progress,
    target_kumulatif,
    deviasi,
    kenaikan_mingguan
   FROM v_project_deviation
  ORDER BY project_id, tanggal_minggu DESC;

create view public.v_alert_candidates with (security_invoker = true) as
WITH proj AS (
         SELECT projects.id,
            projects.kode,
            projects.kode_spi,
            projects.nama,
            projects.customer_id,
            projects.lokasi,
            projects.region_id,
            projects.type_id,
            projects.pm_id,
            projects.pic_teknik,
            projects.kategori_default,
            projects.tgl_mulai,
            projects.target_selesai,
            projects.tgl_bast,
            projects.nilai_kontrak,
            projects.ppn_rate,
            projects.lifecycle_status,
            projects.created_by,
            projects.created_at,
            projects.updated_at
           FROM projects
          WHERE projects.lifecycle_status = ANY (ARRAY['planning'::lifecycle_status, 'in_progress'::lifecycle_status])
        ), rules AS (
         SELECT alert_rules.id,
            alert_rules.kode,
            alert_rules.nama,
            alert_rules.deskripsi,
            alert_rules.level,
            alert_rules.parameter,
            alert_rules.is_active
           FROM alert_rules
          WHERE alert_rules.is_active
        ), latest AS (
         SELECT v_project_latest.report_id,
            v_project_latest.project_id,
            v_project_latest.tanggal_minggu,
            v_project_latest.aktual_kumulatif,
            v_project_latest.reported_progress,
            v_project_latest.target_kumulatif,
            v_project_latest.deviasi,
            v_project_latest.kenaikan_mingguan
           FROM v_project_latest
        )
 SELECT p.id AS project_id,
    r.id AS rule_id,
        CASE
            WHEN l.deviasi <= ((r.parameter ->> 'critical'::text)::numeric) THEN 'critical'::text
            ELSE 'warning'::text
        END::alert_level AS level,
    format('Progres aktual %s%% di bawah target %s%% (deviasi %s poin)'::text, round(l.aktual_kumulatif, 1), round(l.target_kumulatif, 1), round(l.deviasi, 1)) AS pesan,
    NULL::bigint AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'DEVIASI_NEGATIF'::text
     JOIN latest l ON l.project_id = p.id
  WHERE l.deviasi IS NOT NULL AND l.deviasi <= ((r.parameter ->> 'warning'::text)::numeric)
UNION ALL
 SELECT p.id AS project_id,
    r.id AS rule_id,
    r.level,
    format('Progres tidak meningkat selama %s laporan terakhir (aktual %s%%)'::text, r.parameter ->> 'minggu'::text, round(l.aktual_kumulatif, 1)) AS pesan,
    NULL::bigint AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'PROGRES_STAGNAN'::text
     JOIN latest l ON l.project_id = p.id
  WHERE l.aktual_kumulatif < 100::numeric AND (( SELECT count(*) FILTER (WHERE x.kenaikan_mingguan <= 0::numeric) AS count
           FROM ( SELECT d.kenaikan_mingguan
                   FROM v_project_deviation d
                  WHERE d.project_id = p.id
                  ORDER BY d.tanggal_minggu DESC
                 LIMIT ((r.parameter ->> 'minggu'::text)::integer)) x)) = ((r.parameter ->> 'minggu'::text)::integer)
UNION ALL
 SELECT p.id AS project_id,
    r.id AS rule_id,
    r.level,
    format('Melewati target selesai (%s) selama %s hari; progres %s%%'::text, to_char(p.target_selesai::timestamp with time zone, 'DD Mon YYYY'::text), CURRENT_DATE - p.target_selesai, round(COALESCE(l.aktual_kumulatif, 0::numeric), 1)) AS pesan,
    NULL::bigint AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'LEWAT_TARGET_SELESAI'::text
     LEFT JOIN latest l ON l.project_id = p.id
  WHERE CURRENT_DATE > p.target_selesai AND COALESCE(l.aktual_kumulatif, 0::numeric) < 100::numeric
UNION ALL
 SELECT p.id AS project_id,
    r.id AS rule_id,
    r.level,
    format('Sisa %s hari menuju target selesai, progres baru %s%% (batas %s%%)'::text, p.target_selesai - CURRENT_DATE, round(COALESCE(l.aktual_kumulatif, 0::numeric), 1), r.parameter ->> 'progres_min'::text) AS pesan,
    NULL::bigint AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'MENDEKATI_DEADLINE'::text
     LEFT JOIN latest l ON l.project_id = p.id
  WHERE CURRENT_DATE >= (p.target_selesai - ((r.parameter ->> 'hari'::text)::integer)) AND CURRENT_DATE <= p.target_selesai AND COALESCE(l.aktual_kumulatif, 0::numeric) < ((r.parameter ->> 'progres_min'::text)::numeric)
UNION ALL
 SELECT p.id AS project_id,
    r.id AS rule_id,
        CASE
            WHEN c.jumlah >= ((r.parameter ->> 'critical_jumlah'::text)::integer) THEN 'critical'::text
            ELSE r.level::text
        END::alert_level AS level,
    format('%s aktivitas jadwal terlambat'::text, c.jumlah) AS pesan,
    NULL::bigint AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'AKTIVITAS_TERLAMBAT'::text
     JOIN LATERAL ( SELECT count(*) AS jumlah
           FROM v_activity_status a
          WHERE a.project_id = p.id AND a.status = 'terlambat'::text) c ON c.jumlah > 0
UNION ALL
 SELECT p.id AS project_id,
    r.id AS rule_id,
    r.level,
    format('Kendala prioritas tinggi: %s'::text, n.judul) AS pesan,
    n.id AS ref_id
   FROM proj p
     JOIN rules r ON r.kode = 'KENDALA_TINGGI_TERBUKA'::text
     JOIN field_notes n ON n.project_id = p.id
  WHERE n.jenis = 'kendala'::note_kind AND n.prioritas = 'tinggi'::note_priority AND n.status <> 'selesai'::note_status;

create view public.v_projects_list with (security_invoker = true) as
SELECT p.id,
    p.kode,
    p.kode_sementara,
    p.nama,
    p.nama_pekerjaan,
    p.kode_spi,
    p.tahun_kontrak,
    p.lifecycle_status,
    p.retensi_status,
    p.kategori_usaha,
    p.region_id,
    r.nama AS wilayah,
    p.area_id,
    a.nama AS area,
    p.type_id,
    t.nama AS jenis,
    p.pm_id,
    m.nama AS pic_teknik,
    p.tgl_mulai,
    p.target_selesai,
    p.tgl_bast,
    p.nilai_kontrak,
    p.progres_legacy,
    l.aktual_kumulatif AS aktual,
    l.target_kumulatif AS target,
    l.deviasi,
    l.tanggal_minggu AS minggu_laporan,
    h.health_status,
    COALESCE(h.alert_aktif, 0::bigint) AS alert_aktif,
    (p.lifecycle_status = ANY (ARRAY['planning'::lifecycle_status, 'in_progress'::lifecycle_status])) AND (p.tgl_mulai IS NULL OR p.target_selesai IS NULL) AS perlu_dilengkapi
   FROM projects p
     LEFT JOIN regions r ON r.id = p.region_id
     LEFT JOIN areas a ON a.id = p.area_id
     LEFT JOIN project_types t ON t.id = p.type_id
     LEFT JOIN project_managers m ON m.id = p.pm_id
     LEFT JOIN v_project_latest l ON l.project_id = p.id
     LEFT JOIN v_project_health h ON h.project_id = p.id;

revoke all on public.v_boq_item_weights, public.v_boq_version_totals, public.v_project_progress,
              public.v_progress_by_category, public.v_project_deviation, public.v_project_latest,
              public.v_alert_candidates, public.v_projects_list from anon;

-- ---------- 5. FUNGSI: IMPOR RAB -------------------------------------
-- Mengganti SELURUH isi versi draf (bagian + item) dengan isi berkas. Jika proyek belum punya versi RAB,
-- draf "awal" dibuat otomatis. Pada draf addendum (salinan RAB aktif), item yang uraiannya sama dengan
-- item lama mempertahankan item_key-nya sehingga histori progres tetap tersambung.
-- p_payload: {"sections":[{"nomor","nama","urutan","kategori"}], "items":[{"section_nomor","kode","uraian",
--   "kategori","satuan","volume","harga_satuan","nilai","urutan"}]}
create or replace function public.fn_import_boq(
  p_project_id   bigint,
  p_payload      jsonb,
  p_nama_berkas  text default null,
  p_total_dokumen numeric default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ver      public.boq_versions;
  r          record;
  s          jsonb;
  it         jsonb;
  v_map      jsonb := '{}'::jsonb;      -- "uraian#n" -> item_key lama
  v_count    jsonb := '{}'::jsonb;      -- uraian -> jumlah kemunculan pada berkas
  v_secs     jsonb := '{}'::jsonb;      -- nomor -> id bagian
  v_sec_id   bigint;
  v_norm     text;
  v_n        integer;
  v_k        text;
  v_key      uuid;
  v_sections integer := 0;
  v_items    integer := 0;
  v_baru     integer := 0;
  v_tetap    integer := 0;
  v_total    numeric;
begin
  if not public.app_can_write() then
    raise exception 'Tidak berwenang mengimpor RAB' using errcode = '42501';
  end if;
  if not exists (select 1 from public.projects where id = p_project_id) then
    raise exception 'Proyek tidak ditemukan';
  end if;
  if jsonb_typeof(p_payload -> 'items') <> 'array' or jsonb_array_length(p_payload -> 'items') = 0 then
    raise exception 'Berkas tidak memuat item pekerjaan';
  end if;

  select * into v_ver from public.boq_versions where project_id = p_project_id and status = 'draft' for update;
  if not found then
    if exists (select 1 from public.boq_versions where project_id = p_project_id) then
      raise exception 'Belum ada draf. Buat addendum terlebih dahulu, lalu impor ke draf tersebut.';
    end if;
    insert into public.boq_versions (project_id, jenis, created_by) values (p_project_id, 'awal', auth.uid()) returning * into v_ver;
  end if;

  -- peta item lama
  for r in select item_key, lower(btrim(uraian)) as norm,
                  row_number() over (partition by lower(btrim(uraian)) order by urutan, id) as n
             from public.boq_items where version_id = v_ver.id loop
    v_map := v_map || jsonb_build_object(r.norm || '#' || r.n, r.item_key);
  end loop;

  delete from public.boq_items    where version_id = v_ver.id;
  delete from public.boq_sections where version_id = v_ver.id;

  for s in select * from jsonb_array_elements(coalesce(p_payload -> 'sections', '[]'::jsonb)) loop
    insert into public.boq_sections (version_id, nomor, nama, urutan, kategori)
    values (v_ver.id, btrim(s ->> 'nomor'), btrim(s ->> 'nama'), coalesce((s ->> 'urutan')::int, 0),
            coalesce(nullif(s ->> 'kategori', ''), 'other')::public.mep_category)
    returning id into v_sec_id;
    v_secs := v_secs || jsonb_build_object(btrim(s ->> 'nomor'), v_sec_id);
    v_sections := v_sections + 1;
  end loop;

  for it in select * from jsonb_array_elements(p_payload -> 'items') loop
    v_sec_id := (v_secs ->> btrim(it ->> 'section_nomor'))::bigint;
    if v_sec_id is null then
      raise exception 'Item "%" merujuk bagian yang tidak ada (%)', it ->> 'kode', it ->> 'section_nomor';
    end if;
    v_norm := lower(btrim(it ->> 'uraian'));
    v_n := coalesce((v_count ->> v_norm)::int, 0) + 1;
    v_count := v_count || jsonb_build_object(v_norm, v_n);
    v_k := v_norm || '#' || v_n;
    v_key := null;
    if v_map ? v_k then
      v_key := (v_map ->> v_k)::uuid;
      v_map := v_map - v_k;
      v_tetap := v_tetap + 1;
    else
      v_baru := v_baru + 1;
    end if;

    insert into public.boq_items (version_id, section_id, item_key, kode, uraian, kategori, satuan, volume, harga_satuan, nilai, urutan)
    values (v_ver.id, v_sec_id, coalesce(v_key, gen_random_uuid()), btrim(it ->> 'kode'), btrim(it ->> 'uraian'),
            coalesce(nullif(it ->> 'kategori', ''), 'other')::public.mep_category, nullif(btrim(it ->> 'satuan'), ''),
            (it ->> 'volume')::numeric, (it ->> 'harga_satuan')::numeric, nullif(it ->> 'nilai', '')::numeric,
            coalesce((it ->> 'urutan')::int, 0));
    v_items := v_items + 1;
  end loop;

  update public.boq_versions
     set sumber_berkas = nullif(btrim(p_nama_berkas), ''), total_dokumen = p_total_dokumen, diimpor_pada = now()
   where id = v_ver.id;
  select coalesce(sum(nilai), 0) into v_total from public.boq_items where version_id = v_ver.id;

  return jsonb_build_object('version_id', v_ver.id, 'version_no', v_ver.version_no, 'jenis', v_ver.jenis,
    'bagian', v_sections, 'item', v_items, 'total', v_total,
    'dipertahankan', v_tetap, 'baru', v_baru, 'hilang', (select count(*) from jsonb_object_keys(v_map)));
end $$;

-- ---------- 6. FUNGSI: LAPORAN AWAL DARI PROGRES SISTEM LAMA ----------
-- Untuk proyek aktif yang baru dimasukkan RAB-nya: semua item disetel ke persen progres sistem lama
-- (kolom progres_legacy) pada minggu berjalan, sebagai titik awal. Laporan mingguan berikutnya
-- menyempurnakannya per item.
create or replace function public.fn_create_baseline_report(p_project_id bigint)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_pct   numeric;
  v_ver   bigint;
  v_items jsonb;
begin
  if not public.app_can_write() then
    raise exception 'Tidak berwenang membuat laporan' using errcode = '42501';
  end if;
  select progres_legacy into v_pct from public.projects where id = p_project_id;
  if v_pct is null or v_pct <= 0 then
    raise exception 'Proyek ini tidak memiliki progres sistem lama di atas 0%%';
  end if;
  if exists (select 1 from public.progress_reports where project_id = p_project_id) then
    raise exception 'Proyek ini sudah memiliki laporan progres';
  end if;
  select id into v_ver from public.boq_versions where project_id = p_project_id and status = 'aktif';
  if v_ver is null then
    raise exception 'Proyek belum memiliki RAB aktif';
  end if;
  select jsonb_agg(jsonb_build_object('item_key', item_key, 'percent', v_pct)) into v_items
    from public.boq_items where version_id = v_ver;
  return public.fn_submit_progress_report(p_project_id, date_trunc('week', current_date)::date, v_items,
           'Laporan awal dari progres sistem lama (' || v_pct || '%)', null);
end $$;

revoke execute on function public.fn_import_boq(bigint, jsonb, text, numeric) from public, anon;
revoke execute on function public.fn_create_baseline_report(bigint) from public, anon;
grant  execute on function public.fn_import_boq(bigint, jsonb, text, numeric) to authenticated;
grant  execute on function public.fn_create_baseline_report(bigint) to authenticated;
