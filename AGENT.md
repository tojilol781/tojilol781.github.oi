# KiosPanel project: whyu (Nano, Node.js 20)

## Ringkasan
- Aplikasi LMS sederhana SMP PGRI Sumberagung (Ruang Siswa). Entry: `index.js` (Node http, tanpa dependency).
- Port 10260 (PORT dan SERVER_PORT), listen 0.0.0.0. Alamat: http://163.52.135.176:10260.
- Data disimpan di Supabase tabel `public.lms_data` (key text, value jsonb, updated_at). RLS aktif tanpa policy, akses hanya lewat server.
- Keys: `tasks`, `announcements`, `submissions`, `attendance`. SQL: `supabase_lms.sql` (sudah dijalankan user).

## index.js
- Melayani `lms sederhana SMP .html` (konstanta HTML_FILE) di `/` dan `/index.html`.
- File PWA (STATIC_FILES): `manifest-lms.json`, `sw-lms.js`, `icon-192-v2.png`, `icon-512-v2.png`.
- `/supabase-config.js` dari `.env` (SUPABASE_URL, SUPABASE_ANON_KEY).
- Publik: GET `/api/lms/data`, POST `/api/lms/submit`, POST `/api/lms/attendance`.
- Admin (header x-admin-pin = ADMIN_PIN): GET dan POST `/api/admin/lms`, POST `/api/admin/lms/reset` (hapus submissions dan attendance saja, tugas dan pengumuman tetap).
- ADMIN_PIN default ada di kode dan sama dengan ADMIN_KEY di halaman (masih di browser, belum dipindah ke server).
- Helper: handleLms, lmsGet, lmsSet, sbAdmin, readBody (batas 15 MB), sendJson. Service role key hanya di server.
- Lama, tidak disajikan: `micro smp.html`, `manifest.json`, `sw.js`, endpoint `/api/admin/materi` dan `/api/admin/reset` (belum dihapus).

## Frontend
- `lms sederhana SMP .html`: satu file, Tailwind dan Lucide dari CDN. Data tugas, pengumuman, jawaban, absensi dibaca dari server (loadRemoteData, loadAdminLms).
- Tab admin: Kelola Tugas, Pengumuman, Data & Jawaban (tombol Reset Data Siswa, fungsi resetStudentData).
- Service worker didaftarkan ke `/sw-lms.js` (cache `ruang-siswa-v1`, API tidak di-cache).

## Preferensi kerja
- User pakai bahasa Indonesia santai, "codingan", "wpa" = PWA, "mapel".
- Jangan tampilkan PIN, nilai rahasia, atau isi .env. Jangan hapus file atau akun tanpa izin.
- Setiap perubahan HTML: ekstrak `<script>` ke /tmp/imgtool/*.js lalu `node --check`.

## Pending
- Belum diuji end-to-end dari HP (buat tugas, kirim jawaban, cek di admin).
- Login admin masih di browser. Belum disetujui dipindah ke server.
- `.env` belum punya ADMIN_EMAIL, ADMIN_PASSWORD, TEACHER_PASSWORD (tidak dibuat ulang).
- `lms Wahyu .html`, `supabase_setup.sql`, file PWA lama hilang dari root. Belum dikembalikan.
- Dua siswa dengan nama sama tergabung di riwayat.
- Reset riwayat siswa (`/api/admin/lms/reset`) sekarang juga menulis key `reset` = {at}. GET `/api/lms/data` mengembalikan `resetAt`. HP siswa yang `resetAt`-nya lebih baru dari `ruang_siswa_reset_seen` mengosongkan riwayat lokal (tugas dan absensi). Tombol admin: "Reset Riwayat Siswa".
- Dua reset terpisah, hanya admin (header x-admin-pin): POST `/api/admin/lms/reset-admin` = kosongkan tasks dan announcements (tombol "Reset Data Admin" di tab Kelola Tugas). POST `/api/admin/lms/reset` = riwayat siswa (tombol "Reset Riwayat Siswa" di Data & Jawaban).
- Koreksi: `/api/admin/lms/reset-admin` sekarang juga mengosongkan submissions dan attendance (data siswa yang masuk di admin). Riwayat di HP siswa tetap lewat `/api/admin/lms/reset`.
