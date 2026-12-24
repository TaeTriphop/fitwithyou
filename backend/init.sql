-- FitWithYou: สร้างตารางบน PostgreSQL ของเราเอง (ใช้กับ backend/ FastAPI)
-- ไม่มี RLS: สิทธิ์ตรวจที่ API ด้วย header x-app-pin
-- รันซ้ำได้ ไม่ลบข้อมูลเดิม (ใช้ create ... if not exists)
--   psql "$DATABASE_URL" -f backend/init.sql

create table if not exists profiles (
  id text primary key,
  name text not null,
  color text not null,
  avatar_url text not null default '',
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists exercises (
  id text primary key,
  name text not null,
  muscles text not null default '',
  equipment text not null default '',
  categories text[] not null default '{}',
  kind text not null default 'weight' check (kind in ('weight', 'reps', 'time')),
  unit text,
  video_url text not null default '',
  image_url text not null default '',
  created_at timestamptz not null default now()
);

-- ท่าไหนอยู่ในแผนวันไหน (0 = จันทร์ ... 6 = อาทิตย์) และใครเล่น
create table if not exists plan_items (
  id text primary key,
  weekday smallint not null check (weekday between 0 and 6),
  exercise_id text not null references exercises(id) on delete cascade,
  sort int not null default 0,
  who text[] not null default '{}',
  created_at timestamptz not null default now()
);

-- เป้าหมายและน้ำหนักปัจจุบันของแต่ละคนต่อท่า
create table if not exists targets (
  id text primary key,
  profile_id text not null references profiles(id) on delete cascade,
  exercise_id text not null references exercises(id) on delete cascade,
  weight numeric not null default 0,
  sets int not null default 3,
  reps int not null default 12,
  created_at timestamptz not null default now(),
  unique (profile_id, exercise_id)
);

-- วันที่ไปเล่นจริง ใช้แผนของวันไหน + ท่าที่เพิ่มเฉพาะวันนั้น
create table if not exists sessions (
  id text primary key,
  date date not null unique,
  plan_weekday smallint check (plan_weekday between 0 and 6),
  extra_items jsonb not null default '[]',
  substitutions jsonb not null default '[]',
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

-- ผลการเล่น: 1 แถว ต่อ คน ต่อ ท่า ต่อ วัน
create table if not exists results (
  id text primary key,
  session_id text not null references sessions(id) on delete cascade,
  exercise_id text not null references exercises(id) on delete cascade,
  profile_id text not null references profiles(id) on delete cascade,
  weight numeric not null default 0,
  sets_done int not null,
  target_sets int not null,
  target_reps int not null,
  set_reps jsonb,   -- จำนวนครั้งที่ทำได้จริงรายเซ็ท เช่น [12, 8, null] ; null ทั้งช่อง = ผลเก่าหรือคาร์ดิโอ
  distance numeric, -- ระยะทางของคาร์ดิโอ (กม.) ; null = ไม่ได้ใส่
  created_at timestamptz not null default now(),
  unique (session_id, exercise_id, profile_id)
);

-- ฐานข้อมูลที่สร้างไว้ก่อนมีคอลัมน์เหล่านี้ (รันซ้ำได้ ไม่กระทบข้อมูลเดิม)
alter table results add column if not exists set_reps jsonb;
alter table results add column if not exists distance numeric;

create table if not exists exercise_notes (
  id text primary key,
  profile_id text not null references profiles(id) on delete cascade,
  exercise_id text not null references exercises(id) on delete cascade,
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (profile_id, exercise_id)
);

-- ดัชนีสำหรับคอลัมน์ที่อ้างอิงบ่อย (ลบท่า/วันแล้ว cascade ได้เร็ว)
create index if not exists plan_items_exercise_idx on plan_items (exercise_id);
create index if not exists targets_exercise_idx on targets (exercise_id);
create index if not exists results_exercise_idx on results (exercise_id);
create index if not exists results_profile_idx on results (profile_id);
create index if not exists exercise_notes_exercise_idx on exercise_notes (exercise_id);

-- คุณกับแฟน (แก้ชื่อและใส่รูปได้ในแอพ) มีแล้วจะไม่ทับ
insert into profiles (id, name, color, sort) values
  ('p-me', 'ฉัน', '#2251CC', 0),
  ('p-fan', 'แฟน', '#C2580F', 1)
on conflict (id) do nothing;
