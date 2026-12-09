-- LMS sederhana SMP: data tugas, pengumuman, jawaban siswa, dan absensi.
-- Jalankan di Supabase > SQL Editor.

create table if not exists public.lms_data (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);

-- RLS aktif tanpa policy: anon key tidak bisa baca/tulis, hanya server (service_role) yang boleh.
alter table public.lms_data enable row level security;

insert into public.lms_data (key, value) values
  ('tasks', null),
  ('announcements', null),
  ('submissions', '[]'::jsonb),
  ('attendance', '[]'::jsonb)
on conflict (key) do nothing;
