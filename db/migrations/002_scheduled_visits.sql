-- Scheduled HBNC / HBYC visits. Run once in the Supabase SQL editor after 001.
alter table people add column if not exists birth_date date;
alter table people add column if not exists delivery_place text check (delivery_place in ('institution','home'));

create table if not exists scheduled_visits (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references people(id) on delete cascade,
  house_id uuid not null references houses(id),
  asha_id uuid not null references users(id),
  kind text not null check (kind in ('hbnc','hbyc')),
  label text not null,                        -- hbnc_d7, hbyc_m3 ...
  due_on date not null,
  status text not null default 'pending' check (status in ('pending','done')),
  missed int not null default 0,
  last_reason text,
  done_at timestamptz,
  visit_client_id text,
  demo boolean default false,
  created_at timestamptz default now(),
  unique (person_id, label)
);
create index if not exists scheduled_visits_asha_due on scheduled_visits (asha_id, status, due_on);
alter table scheduled_visits enable row level security;
