-- The patient's own door. A code goes to the email on their record; a card with the end of their number opens only the club.
create table clinic.patient_codes (
  token_hash text not null,
  email text not null,
  mobile text not null,
  code_hash text not null,
  tries int not null default 0,
  sends int not null default 1,
  sent_at timestamptz not null default now(),
  until timestamptz not null,
  passed boolean not null default false,
  primary key (token_hash, email)
);
create table clinic.patient_sessions (
  token_hash text primary key,
  patient_id uuid not null references clinic.patients (id),
  scope text not null check (scope in ('club', 'full')),
  via text not null check (via in ('email', 'card')),
  at timestamptz not null default now(),
  until timestamptz not null
);
create index patient_sessions_by_patient on clinic.patient_sessions (patient_id);
