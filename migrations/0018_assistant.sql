-- The assistant inside the app. A conversation belongs to one person and is forgotten a day after it was last used. What it
-- was answered is kept here in small pieces while it is being made, so a phone that was locked, a page opened again or a
-- second device goes on from the last piece it saw, and work cut off in the middle goes on from its last finished step.
-- None of this is in a backup or in the other copy of the clinic, and it moves no pulse: nothing on a screen depends on it.
create table clinic.threads (
  id uuid primary key,
  -- Whose it is. Without a reference: the demo refills the table of staff now and then, and that must not end a conversation.
  staff_id uuid not null,
  -- Their role and offices when it began. When either changes, a new conversation begins.
  may text not null,
  -- What each hidden name and number stands for. The model only ever sees the marks.
  marks jsonb not null default '{}',
  at timestamptz not null default now(),
  used_at timestamptz not null default now()
);
create index threads_by_staff on clinic.threads (staff_id, used_at desc);
create index threads_by_use on clinic.threads (used_at);

create table clinic.turns (
  -- Chosen by the browser, so one press that was sent twice is one turn.
  id uuid primary key,
  thread_id uuid not null references clinic.threads (id) on delete cascade,
  state text not null default 'running' check (state in ('running', 'waiting', 'done', 'stopped', 'failed')),
  why text,
  asked text not null,
  -- The screen it was asked from.
  place text not null,
  -- What the model said and was given in each finished step, with every name hidden.
  said jsonb not null default '[]',
  steps int not null default 0,
  tokens int not null default 0,
  -- Who is working on it. Someone who comes back late from a pause finds another name here and lets go.
  worker uuid,
  stop boolean not null default false,
  at timestamptz not null default now(),
  beat_at timestamptz not null default now(),
  ended_at timestamptz
);
create index turns_by_thread on clinic.turns (thread_id, at);
-- Two devices, or two taps, cannot start two answers at once.
create unique index turns_one_running on clinic.turns (thread_id) where state = 'running';

create table clinic.turn_parts (
  turn_id uuid not null references clinic.turns (id) on delete cascade,
  n int not null,
  part jsonb not null,
  primary key (turn_id, n)
);

-- What it prepared for a person to press. The row is the key: it leaves 'open' once, so nothing is ever done twice.
create table clinic.turn_cards (
  id uuid primary key default gen_random_uuid(),
  turn_id uuid not null references clinic.turns (id) on delete cascade,
  tool text not null,
  input jsonb not null,
  -- Exactly what the person read. It is made again at the moment of pressing, and has to be the same.
  lines jsonb not null,
  mark text not null,
  -- The step it was made in. A step that is done again makes its cards again.
  step int not null,
  state text not null default 'open' check (state in ('open', 'doing', 'done', 'gone', 'failed')),
  said text,
  href text,
  at timestamptz not null default now(),
  until timestamptz not null,
  closed_at timestamptz,
  unique (turn_id, mark)
);
-- The part that turned one sentence into a form is now a part of this. Whoever had switched it off keeps this off too.
update clinic.settings set value = replace(value::text, '"command"', '"assistant"')::jsonb where key = 'ai' and value::text like '%"command"%';
