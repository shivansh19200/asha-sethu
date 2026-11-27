-- Asha Sethu: care ecosystem tables. Run once in the Supabase SQL editor. Safe to re-run (uses IF NOT EXISTS).
-- The browser never talks to these tables; only the server (service-role key) does.
-- Family names exist ONLY in referral_cards.name, are shared only after the family agrees, and are erased on a schedule.
-- All tables have row level security ON and no policies, so the public (anon) key can read nothing.

create extension if not exists pgcrypto;

-- The existing table (kept as is; columns below are what the old code already uses).
create table if not exists visits (
  id uuid primary key default gen_random_uuid(),
  client_id text unique,
  patient_code text not null,
  family_code text,
  patient_type text,
  age_value int,
  age_unit text,
  signs jsonb default '[]',
  answers jsonb default '[]',
  level text,
  record jsonb default '{}',
  asha_name text,
  village text,
  created_at timestamptz default now(),
  referral_sent_at timestamptz,
  received_at timestamptz,
  followup text
);
alter table visits add column if not exists person_id uuid;
alter table visits add column if not exists house_id uuid;
alter table visits add column if not exists case_id uuid;
alter table visits add column if not exists asha_id uuid;
alter table visits add column if not exists visit_type text default 'new';
alter table visits add column if not exists demo boolean default false;
-- (the existing visits.id is left exactly as it is)

create table if not exists places (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('village','facility')),
  lat double precision, lon double precision,
  demo boolean default false,
  created_at timestamptz default now()
);

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username text unique not null,
  role text not null check (role in ('asha','doctor','supervisor','admin')),
  display_name text,
  password_hash text not null,                 -- salted scrypt, never the password
  totp_secret text, totp_confirmed boolean default false,
  device_hash text,                            -- ASHA's registered phone (hash of a random id kept on the phone)
  failed_attempts int default 0, locked_until timestamptz,
  token_version int default 0,                 -- raised on password change/reset to end old sessions
  active boolean default true, must_change boolean default true,
  place_id uuid references places(id), supervisor_id uuid references users(id), facility_id uuid references places(id),
  phone text,                                  -- ASHA's own number, shown on a referral card
  verified boolean default true, reg_no text, reg_council text, verified_by uuid, verified_at timestamptz,
  demo boolean default false,
  created_at timestamptz default now()
);

create table if not exists houses (
  id uuid primary key,                         -- made on the phone so it works offline
  code text unique not null,
  asha_id uuid not null references users(id),
  place_id uuid references places(id),
  house_no text not null,
  lat double precision, lon double precision,  -- one optional pin per HOUSE, never per child, no history
  walk_minutes int,
  demo boolean default false,
  created_at timestamptz default now()
);

create table if not exists people (            -- no names here
  id uuid primary key,
  house_id uuid not null references houses(id),
  kind text not null check (kind in ('mother','newborn')),
  code text unique not null,
  age_value int, age_unit text,
  demo boolean default false,
  created_at timestamptz default now()
);

create table if not exists cases (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  person_id uuid not null references people(id),
  house_id uuid not null references houses(id),
  asha_id uuid not null references users(id),
  level text not null,
  state text not null default 'open' check (state in ('open','closed')),   -- 'escalated' is worked out from due_at, never stored
  opened_at timestamptz default now(), due_at timestamptz,
  closed_at timestamptz, closed_reason text,
  demo boolean default false,
  created_at timestamptz default now()
);
create index if not exists cases_asha_open on cases (asha_id) where state = 'open';
create index if not exists cases_person_open on cases (person_id) where state = 'open';

create table if not exists case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id),
  actor_id uuid, kind text not null, meta jsonb default '{}', at timestamptz default now(),
  created_at timestamptz default now()
);

create table if not exists referrals (
  id uuid primary key default gen_random_uuid(),
  short_id text unique not null,               -- what the QR carries
  case_id uuid not null references cases(id),
  asha_id uuid references users(id),
  facility_id uuid references places(id),
  status text default 'sent' check (status in ('sent','received','outcome')),
  outcome_status text, identity_shared boolean default false, consent_id uuid,
  sent_at timestamptz default now(), received_at timestamptz,
  demo boolean default false,
  created_at timestamptz default now()
);

create table if not exists referral_cards (    -- the only place a family name can live
  id uuid primary key default gen_random_uuid(),
  referral_id uuid not null references referrals(id),
  name text, age_text text, house_text text, village text, asha_phone text,
  erase_after timestamptz,                     -- set when the case closes (closed_at + erase_days)
  hard_erase_at timestamptz,                   -- stops a card living forever if a case is never closed
  erased_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists outcomes (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid not null references referrals(id),
  doctor_id uuid references users(id),
  status text not null, at timestamptz default now(), demo boolean default false,
  created_at timestamptz default now()
);

create table if not exists consents (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid, house_id uuid, asha_id uuid,
  method text not null, strength text not null,
  notice_version text, notice_lang text, notice_text text, notice_hash text,   -- the exact words shown
  facts jsonb default '{}', given_at timestamptz default now(),
  created_at timestamptz default now()
);

create table if not exists access_log (        -- codes only. Never names, phones or signs. NOT deleted by "delete this family".
  id uuid primary key default gen_random_uuid(),
  at timestamptz default now(), actor_id uuid, actor_role text,
  action text not null, subject text, meta jsonb default '{}', demo boolean default false,
  created_at timestamptz default now()
);
create index if not exists access_log_action_at on access_log (action, at desc);

create table if not exists settings (key text primary key, value jsonb not null);

-- Lock everything to the server. No policies = the public key sees nothing.
alter table visits enable row level security;
alter table places enable row level security;
alter table users enable row level security;
alter table houses enable row level security;
alter table people enable row level security;
alter table cases enable row level security;
alter table case_events enable row level security;
alter table referrals enable row level security;
alter table referral_cards enable row level security;
alter table outcomes enable row level security;
alter table consents enable row level security;
alter table access_log enable row level security;
alter table settings enable row level security;
