-- Campaigns: letters to people who said they want to hear, each signed by the doctor, a few held back so their effect can be seen.
create table clinic.campaigns (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('due', 'lapsed', 'second', 'quiet', 'season', 'read', 'friends')),
  name text not null,
  subject text not null default '',
  body text not null default '',
  -- What its audience and its link depend on: an office, a day, a page.
  about jsonb not null default '{}',
  -- Whether it keeps going each morning, for whoever has newly come to fit.
  standing boolean not null default false,
  gift bigint check (gift > 0),
  gift_days int check (gift_days between 3 and 365),
  hold int not null default 10 check (hold between 0 and 50),
  state text not null default 'draft' check (state in ('draft', 'on', 'done', 'stopped')),
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  signed_by uuid references clinic.staff (id),
  signed_at timestamptz,
  ended_at timestamptz,
  updated_at timestamptz not null default now()
);
create unique index campaigns_one_standing on clinic.campaigns (kind) where state = 'on' and standing;
create table clinic.campaign_people (
  campaign_id uuid not null references clinic.campaigns (id),
  patient_id uuid not null references clinic.patients (id),
  arm text not null check (arm in ('sent', 'held')),
  key text not null unique check (key ~ '^[a-z0-9]{10}$'),
  at timestamptz not null default now(),
  opened_at timestamptz,
  left_at timestamptz,
  primary key (campaign_id, patient_id)
);
create index campaign_people_by_patient on clinic.campaign_people (patient_id, at desc);
alter table clinic.outbox add column campaign_id uuid references clinic.campaigns (id);
-- The key in "do not write to me again". It opens nothing else.
alter table clinic.patients add column news_key uuid not null default gen_random_uuid();
alter table clinic.visits add column news boolean not null default false;

do $$ declare t text; begin
  foreach t in array array['campaigns', 'campaign_people'] loop
    execute format('create trigger beat after insert or update or delete on clinic.%I for each statement execute function clinic.beat()', t);
  end loop;
end $$;

alter table clinic.drafts drop constraint drafts_kind_check;
alter table clinic.drafts add constraint drafts_kind_check check (kind in ('brief', 'visit', 'plan', 'open', 'triage', 'reply', 'piece', 'note', 'voice', 'campaign', 'command'));
