-- Everyone who works here has an email of their own, proved with a code sent to it.
alter table clinic.staff add column email text unique check (email = lower(email));
alter table clinic.staff add column email_ok timestamptz;

-- A code that was sent, tied to the browser that asked for it.
create table clinic.codes (
  token_hash text primary key,
  staff_id uuid not null references clinic.staff (id) on delete cascade,
  kind text not null check (kind in ('enter', 'email', 'reset')),
  email text not null,
  code_hash text not null,
  tries int not null default 0,
  sends int not null default 1,
  sent_at timestamptz not null default now(),
  passed boolean not null default false,
  until timestamptz not null
);
create index codes_by_staff on clinic.codes (staff_id);

-- Browsers that have shown a code. The password is still asked there, a code is not.
create table clinic.devices (
  token_hash text primary key,
  staff_id uuid not null references clinic.staff (id) on delete cascade,
  until timestamptz not null,
  created_at timestamptz not null default now()
);
create index devices_by_staff on clinic.devices (staff_id);
