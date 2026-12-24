# Project Controller — PT Sandana

Aplikasi web (PWA) untuk mengendalikan progres, jadwal, dan RAB proyek konstruksi MEP.
Next.js 15 + TypeScript + Tailwind CSS 4 + Supabase, dijalankan di Cloudflare Workers (adaptor OpenNext).

**Status: Tonggak 5A — Laporan** (proyek, RAB, pencatatan di HP, dashboard, Kurva S, alert, jadwal, Gantt, sembilan laporan Excel/PDF/CSV).
Pengaturan lanjutan, manajemen pengguna, dan audit log dikerjakan di sub-tahap berikutnya (5B, 5C).

---

## A. Mengunggah ke GitHub (tanpa menjalankan apa pun di komputer)

> **Perhatian:** jika repositori `proyekhub` sudah berisi aplikasi lain, jangan menimpanya. Buat repositori baru
> (mis. `project-controller`) atau cabang baru (mis. `project-controller`) dan unggah ke sana.

1. Ekstrak berkas zip ini di komputer.
2. Di GitHub: buka repositori tujuan, **Add file → Upload files**.
3. Seret **isi** folder hasil ekstrak (semua berkas dan folder di dalamnya, bukan file zip-nya) ke jendela unggah.
   Pastikan folder `src`, `public`, dan berkas `package.json`, `package-lock.json`, `wrangler.jsonc` ikut terunggah.
   Berkas yang namanya diawali titik (`.gitignore`, `.nvmrc`, `.env.example`) juga harus ikut.
   GitHub membatasi 100 berkas per unggahan; jika perlu, unggah dalam dua kali.
4. Tulis pesan commit (mis. "Tonggak 1: fondasi"), pilih commit ke cabang yang dimaksud, lalu **Commit changes**.

## B. Deploy ke Cloudflare

1. Cloudflare Dashboard → **Workers & Pages → Create → Import a repository** (hubungkan akun GitHub, pilih repositori/cabang tadi).
2. Isi:
   - **Project/Worker name:** `project-controller-sandana` (harus sama dengan `name` di `wrangler.jsonc`)
   - **Build command:** `npx opennextjs-cloudflare build`
   - **Deploy command:** `npx opennextjs-cloudflare deploy`
   - **Root directory:** kosongkan (akar repositori)
3. **Variables** (isi di bagian *Build variables* **dan** *Runtime variables*; nilai `NEXT_PUBLIC_*` ditanam saat build):
   - `NEXT_PUBLIC_SUPABASE_URL` = URL project Supabase (Project Settings → API)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = kunci **anon / publishable** (bukan `service_role`)
   - `NODE_VERSION` = `22`
4. **Save and Deploy**. Setelah selesai, alamatnya berbentuk `https://project-controller-sandana.<akun>.workers.dev`.

Tampilan menu Cloudflare bisa berubah; intinya: hubungkan repositori, jalankan dua perintah di atas, dan isi variabel.

## C. Pengaturan di Supabase

- **Authentication → URL Configuration:** isi *Site URL* dengan alamat `workers.dev` di atas, dan tambahkan `https://<alamat>/**` ke *Redirect URLs*
  (dibutuhkan saat fitur undangan/reset kata sandi dibuat di tonggak berikutnya).
- Pendaftaran publik tetap **nonaktif**. Akun dibuat admin lewat Authentication → Users → Add user.
- Akun baru otomatis `viewer` dan **nonaktif**. Aktifkan dan atur role di Table Editor → `profiles`
  (`is_active = true`, `role` = `admin` / `controller` / `viewer`).

## D. Daftar cek Tonggak 1

Lakukan di HP Android (Chrome) dan di komputer.

1. Buka alamat aplikasi → otomatis ke halaman **Masuk**. Masuk dengan akun admin → muncul **Dashboard** berisi tiga angka
   (Proyek terdaftar, Alert aktif, Kendala terbuka). Jika angka tampil `—`, pembacaan database gagal (periksa variabel dan RLS).
2. Desktop: sidebar biru navy berisi Dashboard, Proyek, Catat, Alert, Laporan, Pengaturan. HP: tab bawah (Dashboard, Proyek, **+ Catat**, Alert, Menu).
3. Role: buat/ubah satu akun menjadi `viewer` → masuk → **tidak ada** Catat dan Pengaturan; membuka `/catat` langsung dialihkan ke Dashboard.
   Akun `controller` → ada Catat, tidak ada Pengaturan.
4. Akun yang belum diaktifkan → setelah masuk tampil halaman **"Akun Anda belum diaktifkan"** dan tombol Keluar.
5. Lencana merah di tab/menu **Alert** muncul bila ada alert aktif.
6. PWA (Android/Chrome): buka halaman **Menu** → tombol **Pasang aplikasi** (atau menu ⋮ → *Pasang aplikasi*) → ikon muncul di layar utama →
   dibuka layar penuh tanpa bilah alamat. Matikan internet (mode pesawat) lalu buka aplikasi → tampil halaman "Anda sedang offline".
7. **Keluar** → kembali ke halaman Masuk; membuka alamat lain tanpa login selalu dialihkan ke Masuk.

## E. Pengembangan lokal (opsional)

```
npm install
cp .env.example .env.local   # isi URL dan kunci anon Supabase
npm run dev                  # http://localhost:3000
npm run typecheck && npm test
npm run cf:preview           # uji versi Cloudflare secara lokal
```

## F. Struktur

```
src/app/login            halaman dan aksi masuk/keluar
src/app/(app)/...        halaman setelah login (Dashboard, Proyek, Catat, Alert, Laporan, Pengaturan, Menu)
src/app/manifest.ts      manifest PWA
src/components           komponen UI, kerangka aplikasi, navigasi, tombol pasang
src/lib/nav.ts           menu dan hak akses per role (diuji di nav.test.ts)
src/lib/supabase/*       klien Supabase (browser, server, middleware)
src/middleware.ts        penyegaran sesi dan pengalihan ke /login
public/sw.js             service worker (hanya cache berkas statis, tidak menyimpan data proyek)
```

## G. Keamanan

- Kunci `anon` memang boleh ada di kode klien; yang melindungi data adalah RLS di database.
- Jangan pernah menaruh kunci `service_role` di repositori atau variabel `NEXT_PUBLIC_*`.
- Berkas `.env*` sudah diabaikan oleh `.gitignore`.

---

## H. Tonggak 2A: migrasi database dan impor data

1. **Jalankan migrasi** di Supabase (SQL Editor, role `postgres`): `supabase/migrations/0007_project_data.sql`, lalu uji dengan
   `supabase/tests/0007_project_data_test.sql` (hasil benar: galat berawalan `LULUS`). Seluruh migrasi `0001`-`0007` dan uji SQL-nya
   disertakan di folder `supabase/` sebagai arsip.
2. Unggah kode ke GitHub (cukup folder `src`, `supabase`, dan berkas yang berubah), tunggu deploy.
3. Masuk sebagai **admin** → **Pengaturan → Impor data**:
   - **1. Database proyek:** pilih `sandana_db_....xlsx` → periksa ringkasan → **Mulai impor**. Aman diulang.
   - **2. Riwayat progres lama:** pilih `Log-Progress-....xlsx` (setelah langkah 1) → **Mulai impor**.
4. Cek: **Proyek** menampilkan proyek aktif (Planning + In Progress); filter **Status → Semua** menampilkan seluruh proyek.
   Proyek aktif tanpa tanggal ditandai "Lengkapi tanggal"; gunakan filter itu untuk melengkapinya lewat tombol **Ubah**.

Aturan impor: status PROGRESS → In Progress; FINISH, FINISH RETENSI, dan RETENSI → Completed (dengan penanda retensi);
BATAL → Cancelled. Baris tanpa kode diberi kode sementara `TBD-xxxx`; kode ganda diberi akhiran `-2`, `-3`.
Tanggal BA/BAST di luar tahun 2000-2100 (mis. 1900) dikosongkan. Kolom opsional `Tgl Mulai` dan `Target Selesai` di Excel ikut dibaca bila ada.

---

## I. Tonggak 2B: RAB

1. **Jalankan migrasi** `supabase/migrations/0008_boq_import.sql` (SQL Editor, role `postgres`), lalu uji dengan `supabase/tests/0008_boq_import_test.sql`
   (hasil benar: galat berawalan `LULUS`). Migrasi ini menyimpan nilai item RAB apa adanya dari dokumen (bukan lagi volume × harga) dan
   menambah fungsi impor RAB dan laporan awal.
2. Unggah folder `src`, `supabase`, dan `README.md` ke GitHub; tunggu Vercel selesai.
3. Buka **Proyek → pilih proyek → tab RAB**:
   - **Belum ada RAB:** *Impor RAB dari Excel* (pembaca mengenali bagian I/II/III, item berharga, total, dan melewati rincian/PPN/subtotal) atau *Buat draf kosong*.
   - **Draf:** periksa hasil, ubah/tambah/hapus item dan bagian, lalu **Aktifkan versi ini**. RAB aktif dikunci.
   - **Addendum:** *Buat addendum* menyalin RAB aktif menjadi draf (tambah/kurang); ubah item atau impor revisi Excel ke draf itu (item dengan
     uraian yang sama mempertahankan identitasnya sehingga histori progres tetap tersambung), lalu aktifkan. Versi lama diarsipkan.
   - **Laporan awal:** untuk proyek yang punya progres sistem lama, tombol *Buat laporan awal* menyetel semua item ke persen tersebut.
   - Peringatan tampil bila total RAB berbeda dari nilai kontrak atau dari total di berkas (hanya peringatan, tidak memblokir).

---

## J. Tonggak 3: mencatat di HP

1. **Jalankan migrasi** `supabase/migrations/0009_fix_submit_report.sql` (SQL Editor, role `postgres`), lalu uji dengan
   `supabase/tests/0009_submit_fix_test.sql` (hasil benar: galat berawalan `LULUS`). Perbaikan ini penting: tanpa itu, memperbarui laporan
   minggu yang sudah ada hanya dengan item yang berubah akan mengembalikan item lain ke nilai minggu lalu.
2. Unggah folder `src` dan `supabase`, serta `package.json`, `package-lock.json`, dan `README.md`; tunggu Vercel selesai.
3. Di HP Android (Chrome): buka tab **Catat** → pilih proyek →
   - **Progres mingguan:** kartu per item dengan tombol ±5, kolom persen, catatan (wajib bila persen turun), dan foto item. Total progres
     dan deviasi terhadap target berubah saat mengisi. Draf tersimpan otomatis di perangkat; **Kirim** hanya aktif saat online.
   - **Catatan lapangan / Kendala / Foto:** formulir sederhana dengan foto. Kendala berprioritas tinggi langsung memicu alert.
4. **Foto** dikompres di perangkat (maks. 1600 px, ±200-400 KB), disimpan di perangkat, dan diunggah otomatis di latar belakang
   (saat aplikasi terbuka dan online). Lencana "foto menunggu" tampil di bilah atas bila ada antrean.
5. **Batasan:** halaman tidak disimpan untuk dibuka offline. Bila Anda menutup aplikasi saat offline, draf tetap aman di perangkat, tetapi
   baru bisa dilanjutkan setelah aplikasi dapat dibuka kembali (online).

---

## K. Tonggak 4A: dashboard, Kurva S, alert

1. **Jalankan migrasi** `supabase/migrations/0010_dashboard.sql` (SQL Editor, role `postgres`), lalu uji dengan
   `supabase/tests/0010_dashboard_test.sql` (hasil benar: galat berawalan `LULUS`).
2. Unggah folder `src` dan `supabase`, serta `package.json`, `package-lock.json` (ada pustaka grafik baru, Recharts), dan `README.md`.
3. **Dashboard (`/`):** 9 kartu KPI, panel "Perlu tindakan segera", Kurva S portofolio, komposisi kesehatan, progres bulanan, peringkat,
   dan kinerja per Wilayah/Area/Jenis/Project Manager. Filter: status, wilayah, area, jenis, PM, tahun kontrak, periode grafik.
   Kartu On Track/Warning/Critical menautkan ke daftar proyek dengan filter yang sama.
4. **Cara menghitung:** progres portofolio = rata-rata **berbobot nilai kontrak** dari laporan terbaru tiap proyek; hanya proyek yang
   sudah dilaporkan (aktual) atau bertarget (target) yang ikut, dan cakupannya ditampilkan. Nilai terealisasi = Σ kontrak × progres.
5. **Detail proyek:** tab **Kurva S** (target vs aktual per minggu) dan **Progres** (per kategori MEP, per bagian RAB, item dengan sisa
   bobot terbesar). **Alert (`/alert`):** daftar aktif dan riwayat 30 hari, filter level dan wilayah, tombol "sudah dilihat".

### K.1 Penyempurnaan dashboard (migrasi 0011)

Jalankan `supabase/migrations/0011_dashboard_refine.sql`, lalu `supabase/tests/0011_dashboard_refine_test.sql` (hasil benar: galat berawalan `LULUS`).
Perubahan: (1) "belum bertanggal" kini selaras dengan pembuat target: proyek lengkap bila punya tanggal mulai dan (tanggal BAST atau target selesai);
(2) Target progres di KPI dan tabel kelompok memakai **target minggu berjalan** sehingga sejalan dengan grafik; (3) proyek yang belum dilaporkan dan tanpa alert
dihitung "Belum dilaporkan", bukan "On Track"; (4) label sumbu grafik tidak terpotong; (5) filter "Laporan progres" pada daftar proyek.

---

## L. Tonggak 4B: jadwal, milestone, Gantt

1. **Jalankan migrasi** `0012_schedule.sql` lalu `0013_target_end_date.sql` (SQL Editor, role `postgres`), dan ujinya
   `tests/0012_schedule_test.sql` serta `tests/0013_target_end_date_test.sql` (hasil benar: galat berawalan `LULUS`).
2. Unggah folder `src` dan `supabase` serta `README.md`.
3. **Detail proyek → tab Jadwal:** ringkasan status, diagram **Gantt** (batang rencana, bagian selesai berwarna menurut status, garis aktual,
   milestone, garis hari ini), daftar aktivitas dengan tindakan cepat (Mulai hari ini, Simpan %, Tandai selesai, Ubah/Hapus), dan milestone.
   Tombol **Buat draf jadwal dari bagian RAB** menyusun aktivitas berurutan sepanjang periode proyek, lama sebanding bobot bagian (titik awal untuk disunting).
4. **Alert** "Aktivitas terlambat" menyala otomatis (critical bila 3 atau lebih aktivitas terlambat) dan menutup sendiri saat kondisinya pulih.
5. **Perubahan aturan target (0013):** untuk proyek yang sedang berjalan, tanggal akhir target adalah **Target Selesai**; tanggal BAST hanya cadangan bila
   Target Selesai kosong (untuk proyek selesai tetap BAST). Target otomatis semua proyek dihitung ulang; target yang diubah manual dipertahankan.

### L.1 Impor database proyek dengan tanggal (perbaikan)

Berkas Excel database proyek boleh memuat kolom **Tgl Mulai** dan **Tgl Target Selesai** (juga dikenali: Target Selesai, Tanggal Mulai, Tanggal Selesai).
Impor lewat **Pengaturan → Impor data → 1. Database proyek**, lalu **centang "Perbarui proyek yang sudah ada…"** (tanpa centang, proyek yang sudah ada dilewati dan tidak menerima tanggal).
Pratinjau menampilkan berapa Tgl Mulai dan Tgl Target Selesai yang terbaca; bila angkanya 0, judul kolom tidak dikenali. Tanggal yang terisi di berkas mengisi proyek; tanggal kosong tidak menghapus
tanggal yang sudah ada di sistem. Baris yang BAST atau target selesainya lebih awal dari tanggal mulai tetap diimpor dengan tanggal yang janggal itu dikosongkan
(muncul sebagai peringatan). Jalankan juga `0014_dashboard_perf.sql` (dashboard lebih cepat; hasil identik).

### L.2 Penyempurnaan alert dan Kurva S (migrasi 0015)

Jalankan `supabase/migrations/0015_alert_progress_dashboard_series.sql`, lalu `supabase/tests/0015_alert_progress_dashboard_series_test.sql` (hasil benar: galat berawalan `LULUS`).
- Alert "Melewati target selesai" dan "Mendekati deadline" memakai **progres sistem lama** sebagai cadangan bila proyek belum punya laporan progres
  (pesan diberi keterangan "(data sistem lama)"); angka berkoma dan nama bulan berbahasa Indonesia. Pesan alert yang aktif diperbarui otomatis.
- Kurva S portofolio memakai aturan target yang sama dengan kartu KPI (sebelum jadwal mulai 0%, sesudah berakhir 100%), sehingga titik "hari ini" sama dengan kartu Target progres.

---

## M. Tonggak 5A: laporan Excel, PDF, dan CSV

1. **Jalankan migrasi** `0016_reports.sql` lalu `0017_timezone_wib.sql` (SQL Editor, role `postgres`), dan ujinya `tests/0016_reports_test.sql` serta
   `tests/0017_timezone_wib_test.sql` (hasil benar: galat berawalan `LULUS`). Migrasi 0017 menyetel zona waktu database ke WIB dan bawaan tanggal catatan
   lapangan ke tanggal WIB; agar zona waktu berlaku segera, mulai ulang proyek (Settings > General > Restart project), atau tunggu koneksi lama diganti.
2. Unggah folder `src` dan `supabase`, serta `package.json`, `package-lock.json` (pustaka baru: write-excel-file dan pdf-lib), dan `README.md`.
3. **Laporan:** menu **Laporan** memuat sembilan kartu: Harian, Mingguan, Bulanan, Rekap Portofolio, Rekap per Wilayah dan Area, Rekap per Project Manager, Deviasi,
   Keterlambatan, dan Nilai Kontrak. Pilih parameter (periode, wilayah, area, PM, jenis, tahun, status), lihat pratinjau, lalu unduh **Excel**, **PDF** (kop berlogo, KPI,
   grafik, tabel dengan judul kolom diulang tiap halaman), atau **CSV** (UTF-8 dengan BOM; satu bagian per berkas, angka mentah bertitik desimal).
4. Pratinjau dan unduhan memakai data yang sama. Angka mengikuti aturan Dashboard (berbobot nilai kontrak; target = target minggu berjalan). PDF dibatasi 400 baris per bagian
   (Excel dan CSV memuat seluruh baris). Kolom informasi tambahan (mis. HPP, tertagih, term payment) hanya ada di Excel/CSV.
