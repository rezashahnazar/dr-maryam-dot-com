-- Requests for a visit. A name, a mobile number, an office and a day: no medical information.
create table clinic.requests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  office text not null check (office in ('karaj', 'tehran')),
  day date not null,
  name text not null check (length(name) between 3 and 80),
  mobile text not null check (mobile ~ '^09[0-9]{9}$'),
  status text not null default 'new' check (status in ('new', 'confirmed', 'visited', 'missed', 'cancelled')),
  clock text check (clock ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  source text not null check (source in ('web', 'phone')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Pressing the button twice makes one request.
create unique index requests_one_open on clinic.requests (mobile, office, day) where status in ('new', 'confirmed');
create index requests_by_day on clinic.requests (office, day, clock);

-- What was done to a request, and at which desk. Rows are only ever added.
create table clinic.events (
  id bigint generated always as identity primary key,
  request_id uuid not null references clinic.requests (id) on delete cascade,
  at timestamptz not null default now(),
  desk text not null,
  status text not null,
  clock text
);
create index events_by_request on clinic.events (request_id, id);

create table clinic.sessions (
  token_hash text primary key,
  scope text not null check (scope in ('all', 'karaj', 'tehran')),
  password_mark text not null,
  expires_at timestamptz not null
);

-- Counts recent tries, to slow down guessing and flooding. Old rows are cleared as new ones arrive.
create table clinic.attempts (key text not null, at timestamptz not null default now());
create index attempts_by_key on clinic.attempts (key, at);
