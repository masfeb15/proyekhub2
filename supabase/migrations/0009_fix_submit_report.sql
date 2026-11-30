-- =====================================================================
-- 0009_fix_submit_report.sql  —  Project Controller (Tonggak 3)
-- Perbaikan fn_submit_progress_report: saat laporan minggu yang SUDAH ADA diperbarui hanya dengan
-- item yang berubah, item lain kini mempertahankan nilai laporan minggu itu (sebelumnya terbaca
-- dari minggu lalu sehingga nilainya ikut kembali turun). Catatan per item juga dipertahankan, dan
-- aturan "persen turun wajib catatan" tidak diminta ulang untuk item yang persennya tidak diubah.
-- Prasyarat: 0001-0008 sudah berhasil dijalankan.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.fn_submit_progress_report(p_project_id bigint, p_tanggal_minggu date, p_items jsonb DEFAULT '[]'::jsonb, p_catatan text DEFAULT NULL::text, p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_project  public.projects;
  v_version  bigint;
  v_existing public.progress_reports;
  v_has      boolean;
  v_prev     bigint;
  v_report   bigint;
  v_n        integer;
  v_bad      text;
  v_prog     numeric;
  v_old      jsonb := '{}'::jsonb;   -- isi laporan yang sudah ada (item_key -> persen, catatan)
  v_ex_id    bigint;
begin
  if not public.app_can_write() then
    raise exception 'Tidak berwenang mengirim laporan progres' using errcode = '42501';
  end if;
  p_items := coalesce(p_items, '[]'::jsonb);

  if extract(isodow from p_tanggal_minggu) <> 1 then
    raise exception 'Tanggal minggu harus hari Senin (awal minggu)';
  end if;
  if p_tanggal_minggu > date_trunc('week', current_date)::date then
    raise exception 'Tidak dapat melaporkan minggu yang belum dimulai';
  end if;

  select * into v_project from public.projects where id = p_project_id;
  if not found then raise exception 'Proyek tidak ditemukan'; end if;
  if v_project.lifecycle_status = 'cancelled' then
    raise exception 'Proyek berstatus cancelled tidak dapat dilaporkan';
  end if;

  select id into v_version from public.boq_versions where project_id = p_project_id and status = 'aktif';
  if v_version is null then
    raise exception 'Proyek belum memiliki RAB aktif';
  end if;

  -- Validasi isi p_items
  select count(*) into v_n from jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text);
  if v_n <> (select count(distinct x.item_key) from jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text)) then
    raise exception 'Terdapat item ganda pada laporan';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text)
              where x.percent is null or x.percent < 0 or x.percent > 100) then
    raise exception 'Persen harus berada di antara 0 dan 100';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text)
              where not exists (select 1 from public.boq_items i where i.version_id = v_version and i.item_key = x.item_key)) then
    raise exception 'Ada item yang tidak termasuk RAB aktif proyek ini';
  end if;

  -- Konflik: laporan minggu ini sudah ada dan sudah berubah sejak draf dimulai
  select * into v_existing from public.progress_reports
   where project_id = p_project_id and tanggal_minggu = p_tanggal_minggu for update;
  v_has := found;
  if v_has and p_expected_updated_at is distinct from v_existing.updated_at then
    raise exception 'KONFLIK: laporan minggu ini sudah diubah sejak draf dimulai. Muat ulang lalu periksa perbedaannya.'
      using errcode = 'PC409';
  end if;

  v_ex_id := case when v_has then v_existing.id end;
  if v_has then
    select coalesce(jsonb_object_agg(item_key::text, jsonb_build_object('p', percent_complete, 'c', catatan)), '{}'::jsonb)
      into v_old from public.progress_items where report_id = v_existing.id;
  end if;

  -- Laporan sebelumnya (dasar penurunan persen dan pewarisan nilai)
  select id into v_prev from public.progress_reports
   where project_id = p_project_id and tanggal_minggu < p_tanggal_minggu
   order by tanggal_minggu desc limit 1;

  -- Persen tidak boleh turun tanpa catatan pada item tersebut
  select string_agg(i.kode, ', ' order by i.urutan) into v_bad
    from jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text)
    join public.boq_items i on i.version_id = v_version and i.item_key = x.item_key
    join public.progress_items pi on pi.report_id = v_prev and pi.item_key = x.item_key
    left join public.progress_items ex on ex.report_id = v_ex_id and ex.item_key = x.item_key
   where x.percent < pi.percent_complete and coalesce(btrim(x.catatan), '') = ''
     and (ex.percent_complete is null or x.percent <> ex.percent_complete);
  if v_bad is not null then
    raise exception 'Persen turun dibanding minggu lalu, catatan wajib diisi untuk item: %', v_bad;
  end if;

  -- Simpan laporan
  if v_has then
    v_report := v_existing.id;
    update public.progress_reports
       set boq_version_id = v_version, catatan = p_catatan, updated_at = now()
     where id = v_report;
    delete from public.progress_items where report_id = v_report;
  else
    insert into public.progress_reports (project_id, tanggal_minggu, boq_version_id, catatan, dibuat_oleh)
    values (p_project_id, p_tanggal_minggu, v_version, p_catatan, auth.uid())
    returning id into v_report;
  end if;

  -- Snapshot lengkap: nilai kiriman, atau warisan minggu lalu, atau 0
  insert into public.progress_items (report_id, item_key, percent_complete, catatan)
  select v_report, i.item_key,
         coalesce(x.percent, (v_old -> (i.item_key::text) ->> 'p')::numeric, pi.percent_complete, 0),
         coalesce(nullif(btrim(x.catatan), ''), v_old -> (i.item_key::text) ->> 'c')
    from public.boq_items i
    left join jsonb_to_recordset(p_items) as x(item_key uuid, percent numeric, catatan text)
           on x.item_key = i.item_key
    left join public.progress_items pi on pi.report_id = v_prev and pi.item_key = i.item_key
   where i.version_id = v_version;

  -- Nilai yang dilaporkan (snapshot) memakai bobot RAB aktif saat ini
  select coalesce(sum(w.bobot * pi.percent_complete / 100.0), 0) into v_prog
    from public.progress_items pi
    join public.boq_items bi on bi.version_id = v_version and bi.item_key = pi.item_key
    join public.v_boq_item_weights w on w.item_id = bi.id
   where pi.report_id = v_report;

  update public.progress_reports set reported_progress = round(v_prog, 4) where id = v_report;
  -- Proyek yang mulai dilaporkan otomatis berstatus in_progress
  update public.projects set lifecycle_status = 'in_progress'
   where id = p_project_id and lifecycle_status = 'planning';
  -- Hitung ulang alert proyek ini
  perform public.fn_evaluate_alerts(p_project_id);
  return v_report;
end $function$;
