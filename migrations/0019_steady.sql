-- The morning's work, one row for each piece of it. A piece that failed is tried again, one that is done is not, and two
-- calls at the same moment do not do it twice.
create table clinic.mornings (
  day date not null,
  step text not null check (step ~ '^[a-z]{2,20}$'),
  state text not null default 'running' check (state in ('running', 'done', 'failed')),
  tries int not null default 1,
  at timestamptz not null default now(),
  primary key (day, step)
);

-- Held for a moment while a letter is on its way to the mail service, so that nobody else sends it meanwhile and no
-- database line stands waiting for an answer from outside.
alter table clinic.outbox add column claimed_at timestamptz;
-- What the mail service says later about a letter it took, such as an address that does not exist, finds its row by this.
create index outbox_by_provider on clinic.outbox (provider_id) where provider_id is not null;
