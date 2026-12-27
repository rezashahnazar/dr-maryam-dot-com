-- People's own agents. An agent holds only what its owner gave it, and what it cannot do alone waits here for a yes.
create table clinic.agent_clients (
  id text primary key,
  name text not null,
  redirects text[] not null,
  at timestamptz not null default now()
);
create table clinic.agent_codes (
  code_hash text primary key,
  client text not null,
  name text not null,
  staff_id uuid not null references clinic.staff (id),
  areas text[] not null,
  writes boolean not null,
  redirect text not null,
  challenge text not null,
  until timestamptz not null
);
create table clinic.agents (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references clinic.staff (id),
  client text not null,
  name text not null,
  areas text[] not null,
  writes boolean not null,
  access_hash text unique,
  access_until timestamptz,
  refresh_hash text unique,
  -- The one before, for a moment: a client that lost the answer may ask again. Later it means someone copied it.
  refresh_before text,
  turned_at timestamptz,
  until timestamptz not null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  ended_at timestamptz
);
create index agents_by_staff on clinic.agents (staff_id) where ended_at is null;
create table clinic.agent_asks (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid references clinic.agents (id),
  staff_id uuid not null references clinic.staff (id),
  tool text not null,
  input jsonb not null,
  lines jsonb not null,
  state text not null default 'waiting' check (state in ('waiting', 'done', 'refused', 'failed', 'ended')),
  answer jsonb,
  at timestamptz not null default now(),
  closed_at timestamptz
);
create index agent_asks_waiting on clinic.agent_asks (staff_id, at) where state = 'waiting';
create trigger beat after insert or update or delete on clinic.agent_asks for each statement execute function clinic.beat();
create trigger beat after insert or update or delete on clinic.agent_codes for each statement execute function clinic.beat();
