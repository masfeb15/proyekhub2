-- =====================================================================
-- 0005b_cron.sql  —  penjadwalan harian evaluasi alert (pg_cron)
-- Jalankan SETELAH 0005_functions.sql, dengan role postgres.
-- Jadwal: setiap hari 06.00 WIB = 23.00 UTC (server Supabase memakai UTC).
-- Jika perintah create extension gagal, aktifkan dulu di Dashboard:
--   Database -> Extensions -> pg_cron.
-- =====================================================================
create extension if not exists pg_cron;

-- cron.schedule dengan nama yang sama memperbarui jadwal (aman dijalankan ulang)
select cron.schedule('evaluate-alerts-daily', '0 23 * * *', $$select public.fn_evaluate_alerts()$$);

-- Cek jadwal:   select jobid, jobname, schedule, active from cron.job;
-- Riwayat jalan: select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
-- Menghapus:    select cron.unschedule('evaluate-alerts-daily');
