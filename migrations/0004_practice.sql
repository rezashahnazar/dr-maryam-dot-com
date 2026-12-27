-- The test a model has to pass before patients read what it writes. Everything in it is invented.
create table clinic.exams (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  model text not null,
  version text not null,
  passed boolean not null,
  sheet jsonb not null,
  staff_id uuid references clinic.staff (id)
);
create index exams_by_model on clinic.exams (model, version, at desc);

-- People who would come sooner, and times that opened because someone else could not come.
create table clinic.waitlist (
  id uuid primary key default gen_random_uuid(),
  office text not null check (office in ('karaj', 'tehran')),
  name text not null check (length(name) between 3 and 80),
  mobile text not null check (mobile ~ '^09[0-9]{9}$'),
  email text check (email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  patient_id uuid references clinic.patients (id),
  -- The visit they already have, which moves when they take an earlier time.
  visit_id uuid references clinic.visits (id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'taken', 'dropped')),
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now()
);
create unique index waitlist_once on clinic.waitlist (office, mobile, name) where status = 'open';
create table clinic.freed (
  id uuid primary key default gen_random_uuid(),
  office text not null check (office in ('karaj', 'tehran')),
  day date not null,
  clock text not null check (clock ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  at timestamptz not null default now(),
  taken_by uuid references clinic.waitlist (id),
  taken_at timestamptz
);
create index freed_ahead on clinic.freed (day) where taken_at is null;

-- Signing in with a face or a fingerprint. Only the public half of each key is here.
create table clinic.passkeys (
  id text primary key,
  staff_id uuid not null references clinic.staff (id) on delete cascade,
  public_key bytea not null,
  counter bigint not null default 0,
  transports text[] not null default '{}',
  label text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index passkeys_by_staff on clinic.passkeys (staff_id);
create table clinic.challenges (
  hash text primary key,
  staff_id uuid references clinic.staff (id) on delete cascade,
  until timestamptz not null
);

-- The number printed on a box, learned the first time it is scanned.
alter table clinic.products add column gtins text[] not null default '{}';

alter table clinic.patients add column review_asked_at timestamptz;
alter table clinic.pieces add column posted jsonb not null default '{}';
-- Answered by the guide, from the site's own pages, with nobody pressing anything.
alter table clinic.messages add column auto boolean not null default false;

alter table clinic.outbox drop constraint outbox_kind_check;
alter table clinic.outbox add constraint outbox_kind_check check (kind in ('confirm', 'remind', 'cancel', 'office', 'doctor', 'digest', 'followup', 'sooner', 'review'));

do $$
declare t text;
begin
  foreach t in array array['waitlist', 'freed'] loop
    execute format('create trigger stamp after insert or update on clinic.%I for each row execute function clinic.stamp(''id'')', t);
  end loop;
end $$;
