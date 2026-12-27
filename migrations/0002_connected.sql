-- When each office is open, and when it is not.
create table clinic.hours (
  office text not null check (office in ('karaj', 'tehran')),
  weekday text not null check (weekday in ('Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri')),
  opens text not null check (opens ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  closes text not null check (closes ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  check (opens < closes),
  primary key (office, weekday)
);
create table clinic.closures (
  id uuid primary key default gen_random_uuid(),
  office text check (office in ('karaj', 'tehran')),
  first date not null,
  last date not null,
  label text not null,
  staff_id uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  check (first <= last)
);
create table clinic.settings (key text primary key, value jsonb not null, at timestamptz not null default now());

-- Email is optional, and is the only way the clinic writes to a patient by itself.
alter table clinic.patients add column email text check (email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$');
alter table clinic.visits add column email text check (email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$');
-- Letters waiting to go. A changed visit drops the ones that no longer fit and writes new ones.
create table clinic.outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('confirm', 'remind', 'cancel', 'office', 'doctor', 'digest')),
  visit_id uuid references clinic.visits (id) on delete cascade,
  email text not null,
  subject text not null,
  body text not null,
  send_at timestamptz not null default now(),
  status text not null default 'waiting' check (status in ('waiting', 'handed', 'failed', 'dropped')),
  tries int not null default 0,
  provider_id text,
  problem text,
  created_at timestamptz not null default now(),
  handed_at timestamptz
);
create index outbox_waiting on clinic.outbox (send_at) where status = 'waiting';
create index outbox_by_visit on clinic.outbox (visit_id);

-- Conversations that arrive by themselves.
alter table clinic.messages add column thread text;
alter table clinic.messages add column external_id text;
alter table clinic.messages add column delivered_at timestamptz;
create unique index messages_once on clinic.messages (channel, external_id) where external_id is not null;

-- What patients answer before a visit.
create table clinic.intakes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  answers jsonb not null,
  at timestamptz not null default now()
);
create index intakes_by_patient on clinic.intakes (patient_id, at desc);

-- Every question put to the guide, with what it said. Names and numbers are taken out first.
create table clinic.guide (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  stage text not null check (stage in ('staff', 'patients')),
  question text not null,
  kind text not null check (kind in ('warning', 'answer', 'person')),
  answer text not null,
  page text,
  model text,
  good boolean,
  marked_by uuid references clinic.staff (id)
);
create index guide_by_time on clinic.guide (at desc);

-- Pairs of pictures on the public site. Each is a cropped copy, never the picture in the record.
create table clinic.gallery (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid references clinic.patients (id),
  treatment text not null,
  caption text,
  apart text not null,
  width int not null,
  height int not null,
  before bytea not null,
  after bytea not null,
  consent text not null,
  staff_id uuid references clinic.staff (id),
  published_at timestamptz not null default now(),
  withdrawn_at timestamptz
);
create index gallery_open on clinic.gallery (published_at desc) where withdrawn_at is null;

-- Keeping two copies of the clinic the same: the one on the internet, and the one in an office. --------------
-- For every row, when it last changed, in which transaction, and which side the change came from.
create table clinic.stamps (
  tbl text not null,
  key text not null,
  tx xid8 not null default pg_current_xact_id(),
  at timestamptz not null default clock_timestamp(),
  origin text not null default '',
  primary key (tbl, key)
);
create index stamps_by_tx on clinic.stamps (tx);
create table clinic.hubs (
  id uuid primary key default gen_random_uuid(),
  office text not null check (office in ('karaj', 'tehran')),
  key_hash text not null unique,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  ended_at timestamptz
);
-- The same row changed on both sides while they were apart. The later one stands, and a person looks at it.
create table clinic.conflicts (
  id uuid primary key default gen_random_uuid(),
  tbl text not null,
  key text not null,
  stood jsonb,
  gave_way jsonb,
  why text not null,
  at timestamptz not null default now(),
  seen_at timestamptz
);

create function clinic.stamp() returns trigger language plpgsql as $$
declare
  r jsonb := to_jsonb(new);
  before jsonb;
  k text := (select string_agg(r ->> c, '|' order by n) from unnest(tg_argv) with ordinality as a(c, n));
begin
  if tg_op = 'UPDATE' then
    before := to_jsonb(old);
    -- Where a photo is kept differs between the two copies. That is not a change to the photo.
    if r - 'bytes' - 'path' = before - 'bytes' - 'path' then return null; end if;
  end if;
  insert into clinic.stamps (tbl, key, tx, at, origin)
  values (tg_table_name, k, pg_current_xact_id(),
    coalesce(nullif(current_setting('clinic.sync_at', true), '')::timestamptz, clock_timestamp()),
    coalesce(current_setting('clinic.sync_from', true), ''))
  on conflict (tbl, key) do update set tx = excluded.tx, at = excluded.at, origin = excluded.origin;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['staff', 'audit', 'links', 'patients', 'visits', 'visit_events', 'notes', 'consents', 'photos', 'products', 'batches', 'treatments', 'stock_moves', 'returns', 'charges', 'payments', 'obligations', 'expenses', 'messages', 'passes', 'checkins', 'intakes', 'closures', 'gallery'] loop
    execute format('create trigger stamp after insert or update on clinic.%I for each row execute function clinic.stamp(''id'')', t);
  end loop;
end $$;
create trigger stamp after insert or update on clinic.link_days for each row execute function clinic.stamp('link_id', 'day');
create trigger stamp after insert or update on clinic.photo_keys for each row execute function clinic.stamp('patient_id');
create trigger stamp after insert or update on clinic.rules for each row execute function clinic.stamp('item');
create trigger stamp after insert or update on clinic.prices for each row execute function clinic.stamp('item', 'office', 'since');
create trigger stamp after insert or update on clinic.closes for each row execute function clinic.stamp('office', 'day');
create trigger stamp after insert or update on clinic.hours for each row execute function clinic.stamp('office', 'weekday');
