-- =====================================================================
-- 0012_schedule.sql  —  Project Controller (Tonggak 4B)
-- Isi: fn_generate_activities — membuat DRAF jadwal awal dari bagian RAB aktif.
--      Bagian disusun berurutan sepanjang periode proyek (awal bagian berikutnya = hari setelah akhir bagian sebelumnya);
--      lama tiap bagian sebanding bobotnya. Bagian sangat kecil pada periode pendek boleh berimpit satu hari di ujung periode.
--      Hasilnya hanya titik awal untuk disunting controller.
-- Prasyarat: 0001-0011 sudah berhasil dijalankan.
-- =====================================================================
create or replace function public.fn_generate_activities(p_project_id bigint)
returns integer
language plpgsql set search_path = public as $$
declare
  v_start date; v_end date; v_days integer; v_n integer;
begin
  if auth.uid() is not null and not public.app_can_write() then
    raise exception 'Tidak berwenang membuat jadwal.' using errcode = '42501';
  end if;

  select p.tgl_mulai, coalesce(p.target_selesai, p.tgl_bast) into v_start, v_end from public.projects p where p.id = p_project_id;
  if not found then raise exception 'Proyek tidak ditemukan.' using errcode = 'P0001'; end if;
  if v_start is null or v_end is null then
    raise exception 'Isi tanggal mulai dan target selesai proyek terlebih dahulu.' using errcode = 'P0001';
  end if;
  if v_end < v_start then raise exception 'Target selesai lebih awal dari tanggal mulai.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.activities where project_id = p_project_id) then
    raise exception 'Jadwal sudah berisi aktivitas. Hapus dulu bila ingin membuat ulang.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.boq_versions where project_id = p_project_id and status = 'aktif') then
    raise exception 'RAB aktif belum ada. Aktifkan RAB terlebih dahulu.' using errcode = 'P0001';
  end if;

  v_days := v_end - v_start + 1;

  with secs as (
    select s.id, s.nomor, s.nama, s.kategori, s.urutan,
           greatest(coalesce(sum(w.bobot), 0), 0.5) as wt          -- bagian tanpa bobot tetap diberi jatah kecil
      from public.boq_sections s
      join public.boq_versions v on v.id = s.version_id and v.project_id = p_project_id and v.status = 'aktif'
      left join public.boq_items i on i.section_id = s.id
      left join public.v_boq_item_weights w on w.item_id = i.id
     group by s.id, s.nomor, s.nama, s.kategori, s.urutan
  ), cum as (
    select *, sum(wt) over (order by urutan, id) as c_after, sum(wt) over () as total,
           row_number() over (order by urutan, id) as rn
      from secs
  )
  insert into public.activities (project_id, nama, urutan, kategori, rencana_mulai, rencana_selesai)
  select p_project_id,
         left(nomor || '. ' || nama, 200), rn::integer * 10, kategori,
         least(v_start + round(v_days * (c_after - wt) / total)::integer, v_end),
         least(greatest(least(v_start + round(v_days * (c_after - wt) / total)::integer, v_end),
                        v_start + round(v_days * c_after / total)::integer - 1), v_end)
    from cum;

  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'RAB aktif belum memiliki bagian.' using errcode = 'P0001'; end if;
  return v_n;
end $$;

revoke execute on function public.fn_generate_activities(bigint) from public, anon;
grant  execute on function public.fn_generate_activities(bigint) to authenticated;
