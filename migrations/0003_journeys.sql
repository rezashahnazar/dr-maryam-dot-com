-- What a model prepares, and what a person made of it. Nothing here becomes part of a record by itself.
alter table clinic.drafts drop constraint drafts_kind_check;
alter table clinic.drafts add constraint drafts_kind_check check (kind in ('brief', 'note', 'reply', 'visit', 'plan', 'triage', 'open', 'piece', 'voice'));
-- The same material gives the same draft, so opening a record twice asks once.
alter table clinic.drafts add column mark text;
create index drafts_by_mark on clinic.drafts (patient_id, kind, mark);

-- Things said in a record that nothing later settled. The words are the record's own, copied exactly.
create table clinic.loose_ends (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  note_id uuid not null references clinic.notes (id),
  quote text not null check (length(quote) between 6 and 400),
  why text not null,
  status text not null default 'open' check (status in ('open', 'done', 'dropped')),
  closed_by uuid references clinic.staff (id),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  -- Something set aside once is not brought up again.
  unique (note_id, quote)
);
create index loose_ends_open on clinic.loose_ends (patient_id) where status = 'open';

-- What the patient takes home, in plain words, shown on their page only after the doctor signs it.
create table clinic.plans (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  visit_id uuid references clinic.visits (id),
  body text not null check (length(body) between 5 and 3000),
  signed_by uuid not null references clinic.staff (id),
  signed_at timestamptz not null default now(),
  ended_at timestamptz
);
create index plans_by_patient on clinic.plans (patient_id, signed_at desc);

-- "How are you?", asked on the days the doctor chose for a treatment.
alter table clinic.rules add column check_days int[] not null default '{}';
create table clinic.followups (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  treatment_id uuid not null references clinic.treatments (id),
  office text not null check (office in ('karaj', 'tehran')),
  due date not null,
  status text not null default 'open' check (status in ('open', 'sent', 'answered', 'dropped')),
  sent_at timestamptz,
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index followups_due on clinic.followups (due) where status in ('open', 'sent');
alter table clinic.outbox drop constraint outbox_kind_check;
alter table clinic.outbox add constraint outbox_kind_check check (kind in ('confirm', 'remind', 'cancel', 'office', 'doctor', 'digest', 'followup'));

-- What a message is about, as the model read it: {topic, line, reply}.
alter table clinic.messages add column hint jsonb;

-- From a reel to a caption, slides and a page of the site.
create table clinic.pieces (
  id uuid primary key default gen_random_uuid(),
  said text not null,
  title text not null default '',
  caption text not null default '',
  slides jsonb not null default '[]',
  body text not null default '',
  -- Sentences the doctor has to confirm before anything is published.
  doubts jsonb not null default '[]',
  slug text unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,60}$'),
  treatment text,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  signed_by uuid references clinic.staff (id),
  published_at timestamptz,
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['loose_ends', 'plans', 'followups', 'pieces'] loop
    execute format('create trigger stamp after insert or update on clinic.%I for each row execute function clinic.stamp(''id'')', t);
  end loop;
end $$;
