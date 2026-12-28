-- What the models did here: which piece of work, how long it took, what it cost and how it ended. Never a word of what
-- was sent or answered. Each copy keeps its own.
create table clinic.runs (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind ~ '^[a-z]{2,20}$'),
  model text not null check (char_length(model) <= 80),
  ok boolean not null,
  -- slow, busy, broken, refused, resting, empty, cut or limit
  why text check (why ~ '^[a-z]{2,12}$'),
  ms integer not null check (ms >= 0),
  tokens integer,
  usd numeric(12, 8) not null default 0
);
create index on clinic.runs (at);
