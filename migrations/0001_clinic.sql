-- One practice, two offices, one doctor. Amounts are whole tomans. Days are standard dates in Tehran.
-- Notes, treatments, stock moves, charges, payments and expenses are never edited or deleted: a mistake
-- is crossed out (void_*) and written again.

create function clinic.keep() returns trigger language plpgsql as $$
begin
  -- A row arriving from the other copy of the clinic was already checked where it was written.
  if current_setting('clinic.sync', true) = 'on' then
    return new;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'rows of % are never deleted', tg_table_name;
  end if;
  if old.void_at is not null
     or (to_jsonb(new) - 'void_at' - 'void_by' - 'void_why') is distinct from (to_jsonb(old) - 'void_at' - 'void_by' - 'void_why') then
    raise exception 'rows of % are never edited', tg_table_name;
  end if;
  return new;
end $$;

-- People who work here
create table clinic.staff (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 3 and 80),
  mobile text not null unique check (mobile ~ '^09[0-9]{9}$'),
  role text not null check (role in ('doctor', 'assistant', 'admin')),
  offices text[] not null check (offices <@ array['karaj', 'tehran']),
  password text,
  invite_hash text unique,
  invite_until timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table clinic.sessions (
  token_hash text primary key,
  staff_id uuid not null references clinic.staff (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
-- Counts recent tries, to slow down guessing and flooding. Old rows are cleared as new ones arrive.
create table clinic.attempts (key text not null, at timestamptz not null default now());
create index attempts_by_key on clinic.attempts (key, at);
create table clinic.audit (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default clock_timestamp(),
  staff_id uuid references clinic.staff (id),
  action text not null,
  patient_id uuid,
  detail jsonb not null default '{}'
);
create index audit_by_time on clinic.audit (at desc);
create index audit_by_patient on clinic.audit (patient_id, at desc);

-- Where people come from
create table clinic.links (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  title text not null,
  channel text not null check (channel in ('instagram', 'telegram', 'bale', 'whatsapp', 'other')),
  target text not null default '/',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
-- How many times a link was opened on a day. Nothing about who opened it.
create table clinic.link_days (
  link_id uuid not null references clinic.links (id) on delete cascade,
  day date not null,
  opens int not null default 0,
  primary key (link_id, day)
);

-- Patients and visits
create table clinic.patients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 3 and 80),
  mobile text not null check (mobile ~ '^09[0-9]{9}$'),
  birth_year int check (birth_year between 1280 and 1450),
  office text not null check (office in ('karaj', 'tehran')),
  link_id uuid references clinic.links (id) on delete set null,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index patients_by_mobile on clinic.patients (mobile);

create table clinic.visits (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  office text not null check (office in ('karaj', 'tehran')),
  day date not null,
  clock text check (clock ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  minutes int not null default 20 check (minutes between 5 and 240),
  name text not null check (length(name) between 3 and 80),
  mobile text not null check (mobile ~ '^09[0-9]{9}$'),
  patient_id uuid references clinic.patients (id),
  status text not null default 'new' check (status in ('new', 'confirmed', 'arrived', 'done', 'missed', 'cancelled')),
  source text not null check (source in ('web', 'phone', 'walkin')),
  link_id uuid references clinic.links (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Pressing the button twice makes one request. A mother can still book for two children.
create unique index visits_one_open on clinic.visits (mobile, name, office, day) where status in ('new', 'confirmed', 'arrived');
create index visits_by_day on clinic.visits (day, office, clock);
create index visits_by_patient on clinic.visits (patient_id, day desc);
create table clinic.visit_events (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references clinic.visits (id) on delete cascade,
  at timestamptz not null default clock_timestamp(),
  staff_id uuid references clinic.staff (id),
  status text not null,
  clock text
);
create index visit_events_by_visit on clinic.visit_events (visit_id, at);

-- The clinical record
create table clinic.notes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  visit_id uuid references clinic.visits (id),
  kind text not null check (kind in ('note', 'warning')),
  body text not null check (length(body) between 1 and 8000),
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text
);
create index notes_by_patient on clinic.notes (patient_id, at desc);
create trigger notes_keep before update or delete on clinic.notes for each row execute function clinic.keep();

-- The latest row of a kind is the answer in force.
create table clinic.consents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  kind text not null check (kind in ('care', 'teaching', 'publication')),
  given boolean not null,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default clock_timestamp()
);
create index consents_by_patient on clinic.consents (patient_id, kind, at desc);

-- A photo is encrypted with its patient's own key before it is stored, so neither half is enough alone.
create table clinic.photo_keys (patient_id uuid primary key references clinic.patients (id), key bytea not null);
create table clinic.photos (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  visit_id uuid references clinic.visits (id),
  angle text not null check (angle in ('front', 'right45', 'left45', 'right', 'left', 'detail')),
  width int not null,
  height int not null,
  path text,
  bytes bytea,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  -- A photo without path and bytes is still on its way from the other copy of the clinic.
  removed_at timestamptz
);
create index photos_by_patient on clinic.photos (patient_id, at desc);

-- Stock
create table clinic.products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  unit text not null,
  items text[] not null default '{}',
  low numeric not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table clinic.batches (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references clinic.products (id),
  office text not null check (office in ('karaj', 'tehran')),
  lot text not null,
  expires date not null,
  code text,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  unique (product_id, office, lot)
);

create table clinic.treatments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  visit_id uuid references clinic.visits (id),
  office text not null check (office in ('karaj', 'tehran')),
  day date not null,
  item text not null,
  batch_id uuid references clinic.batches (id),
  amount numeric check (amount > 0),
  unit text,
  areas jsonb not null default '[]',
  photo_id uuid references clinic.photos (id),
  points jsonb not null default '[]',
  note text,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text
);
create index treatments_by_patient on clinic.treatments (patient_id, day desc);
create index treatments_by_batch on clinic.treatments (batch_id);
create trigger treatments_keep before update or delete on clinic.treatments for each row execute function clinic.keep();

create table clinic.stock_moves (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references clinic.batches (id),
  kind text not null check (kind in ('in', 'use', 'waste', 'count')),
  qty numeric not null check (qty <> 0),
  treatment_id uuid references clinic.treatments (id),
  note text,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text
);
create index stock_moves_by_batch on clinic.stock_moves (batch_id);
create trigger stock_moves_keep before update or delete on clinic.stock_moves for each row execute function clinic.keep();

-- Coming back. Rules hold what Dr. Maryam last chose for a treatment, offered again next time.
create table clinic.rules (
  item text primary key,
  review_days int check (review_days > 0),
  repeat_days int check (repeat_days > 0)
);
create table clinic.returns (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  treatment_id uuid references clinic.treatments (id),
  office text not null check (office in ('karaj', 'tehran')),
  kind text not null check (kind in ('review', 'repeat', 'call')),
  due date not null,
  note text,
  status text not null default 'open' check (status in ('open', 'done', 'dropped')),
  closed_by uuid references clinic.staff (id),
  closed_at timestamptz,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now()
);
create index returns_open on clinic.returns (due) where status = 'open';
create index returns_by_patient on clinic.returns (patient_id, due);

-- Money. A price is in force from its day until a later one. Null means the office stopped offering it.
create table clinic.prices (
  item text not null,
  office text not null check (office in ('karaj', 'tehran')),
  toman bigint check (toman > 0),
  since date not null,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  primary key (item, office, since)
);
create table clinic.charges (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  visit_id uuid references clinic.visits (id),
  treatment_id uuid references clinic.treatments (id),
  office text not null check (office in ('karaj', 'tehran')),
  day date not null,
  label text not null,
  toman bigint not null check (toman > 0),
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text
);
create index charges_by_patient on clinic.charges (patient_id);
create index charges_by_day on clinic.charges (office, day);
create trigger charges_keep before update or delete on clinic.charges for each row execute function clinic.keep();

-- A refund is a payment below zero.
create table clinic.payments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  visit_id uuid references clinic.visits (id),
  office text not null check (office in ('karaj', 'tehran')),
  day date not null,
  method text not null check (method in ('pos', 'card', 'cash')),
  toman bigint not null check (toman <> 0),
  note text,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text
);
create index payments_by_patient on clinic.payments (patient_id);
create index payments_by_day on clinic.payments (office, day);
create trigger payments_keep before update or delete on clinic.payments for each row execute function clinic.keep();

-- Rent, instalments, permits, servicing: anything with a date that must not be forgotten.
create table clinic.obligations (
  id uuid primary key default gen_random_uuid(),
  office text check (office in ('karaj', 'tehran')),
  label text not null,
  due date not null,
  every text not null check (every in ('once', 'month', 'quarter', 'year')),
  toman bigint check (toman > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table clinic.expenses (
  id uuid primary key default gen_random_uuid(),
  office text check (office in ('karaj', 'tehran')),
  day date not null,
  kind text not null check (kind in ('rent', 'salary', 'stock', 'device', 'bills', 'other')),
  label text not null,
  toman bigint not null check (toman > 0),
  obligation_id uuid references clinic.obligations (id),
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text
);
create index expenses_by_day on clinic.expenses (day);
create trigger expenses_keep before update or delete on clinic.expenses for each row execute function clinic.keep();
create table clinic.closes (
  office text not null check (office in ('karaj', 'tehran')),
  day date not null,
  expected jsonb not null,
  counted jsonb not null,
  note text,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  primary key (office, day)
);

-- Messages, and the patient's own page
create table clinic.messages (
  id uuid primary key default gen_random_uuid(),
  office text check (office in ('karaj', 'tehran')),
  channel text not null check (channel in ('instagram', 'telegram', 'bale', 'whatsapp', 'phone', 'page')),
  who text not null,
  body text not null,
  need text not null default 'assistant' check (need in ('assistant', 'doctor')),
  patient_id uuid references clinic.patients (id),
  status text not null default 'open' check (status in ('open', 'done')),
  reply text,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  closed_by uuid references clinic.staff (id),
  closed_at timestamptz
);
create index messages_open on clinic.messages (created_at) where status = 'open';
create table clinic.passes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  token_hash text not null unique,
  until timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now()
);
create table clinic.checkins (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  feeling text not null check (feeling in ('fine', 'question', 'warning')),
  signs text[] not null default '{}',
  body text,
  at timestamptz not null default now(),
  seen_by uuid references clinic.staff (id),
  seen_at timestamptz
);
create index checkins_unseen on clinic.checkins (at) where seen_at is null;

-- Drafts written by a model: what was sent, what came back, and whether a person kept it.
create table clinic.drafts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('brief', 'note', 'reply')),
  model text not null,
  prompt_version text not null,
  sent text not null,
  got text not null,
  patient_id uuid references clinic.patients (id),
  staff_id uuid references clinic.staff (id),
  kept boolean,
  at timestamptz not null default now()
);

-- Entries made without internet carry their own id, so sending one twice changes nothing.
create table clinic.offline_ops (
  id uuid primary key,
  staff_id uuid not null references clinic.staff (id),
  kind text not null,
  result text not null,
  at timestamptz not null default now()
);
