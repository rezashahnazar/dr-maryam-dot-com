-- Where the money is, what was promised, and what the bank says. Amounts are whole tomans. The rule of the first migration
-- holds: nothing here is edited or deleted; a mistake is crossed out, or put right by a new entry that points at the old one.

-- For rows that are written once and never even crossed out.
create function clinic.keep_whole() returns trigger language plpgsql as $$
begin
  if current_setting('clinic.sync', true) = 'on' then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  raise exception 'rows of % are never edited or deleted', tg_table_name;
end $$;

-- Each card reader, the bank card people pay to, the cash drawer of each office and its small-cash box. The first ones are
-- here from the start with the same ids in both copies, so nothing has to be set up before the first payment.
create table clinic.accounts (
  id uuid primary key default gen_random_uuid(),
  -- Empty for one that serves both offices.
  office text check (office in ('karaj', 'tehran')),
  kind text not null check (kind in ('pos', 'card', 'cash', 'box')),
  name text not null check (char_length(name) between 2 and 60),
  -- What was in it on the day the counting began.
  opening bigint not null default 0,
  opened_on date,
  -- Which column of its statement is which, remembered after the first time.
  map jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into clinic.accounts (id, office, kind, name) values
  ('00000021-0000-4000-a000-000000000001', 'karaj', 'pos', 'کارت‌خوان کرج'), ('00000021-0000-4000-a000-000000000002', 'tehran', 'pos', 'کارت‌خوان تهران'),
  ('00000021-0000-4000-a000-000000000003', null, 'card', 'کارت بانکی مطب'),
  ('00000021-0000-4000-a000-000000000004', 'karaj', 'cash', 'صندوق کرج'), ('00000021-0000-4000-a000-000000000005', 'tehran', 'cash', 'صندوق تهران'),
  ('00000021-0000-4000-a000-000000000006', 'karaj', 'box', 'تنخواه کرج'), ('00000021-0000-4000-a000-000000000007', 'tehran', 'box', 'تنخواه تهران');
-- Where a payment went when it does not say: every payment from before this day, and every plain one after it.
create function clinic.till(office text, method text) returns uuid language sql immutable as $$
  select (case method when 'card' then '00000021-0000-4000-a000-000000000003'
    when 'pos' then case office when 'karaj' then '00000021-0000-4000-a000-000000000001' else '00000021-0000-4000-a000-000000000002' end
    when 'cash' then case office when 'karaj' then '00000021-0000-4000-a000-000000000004' else '00000021-0000-4000-a000-000000000005' end end)::uuid
$$;

-- A receipt for every time money was taken. Its number runs without a gap for each office, Persian year and copy of the
-- clinic: the office computer has a series of its own, so two copies that are apart never give one number twice.
create table clinic.receipts (
  id uuid primary key default gen_random_uuid(),
  office text not null check (office in ('karaj', 'tehran')),
  year int not null check (year between 1400 and 1600),
  series text not null default '' check (char_length(series) <= 2),
  n int not null check (n > 0),
  patient_id uuid not null references clinic.patients (id),
  visit_id uuid references clinic.visits (id),
  toman bigint not null,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  unique (office, year, series, n)
);
create index receipts_by_patient on clinic.receipts (patient_id, at desc);
create trigger receipts_keep before update or delete on clinic.receipts for each row execute function clinic.keep_whole();

-- Paying a bill in parts: how much, and which part is due when.
create table clinic.agreements (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  visit_id uuid references clinic.visits (id),
  office text not null check (office in ('karaj', 'tehran')),
  toman bigint not null check (toman > 0),
  parts jsonb not null,
  note text,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text
);
create index agreements_by_patient on clinic.agreements (patient_id) where void_at is null;
create trigger agreements_keep before update or delete on clinic.agreements for each row execute function clinic.keep();

create table clinic.imports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('bank', 'expenses', 'owed')),
  account_id uuid references clinic.accounts (id),
  name text not null default '',
  hash text not null,
  made int not null default 0,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by uuid references clinic.staff (id)
);
-- A photo of a paper bill, each encrypted with a key of its own. Never a picture of a patient.
create table clinic.papers (
  id uuid primary key default gen_random_uuid(),
  key bytea not null,
  width int not null,
  height int not null,
  path text,
  bytes bytea,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  removed_at timestamptz
);

-- One bill, more ways to write on it. A discount is a line below zero, so every sum of a bill is still one sum.
alter table clinic.charges drop constraint charges_toman_check;
alter table clinic.charges
  add column kind text not null default 'line' check (kind in ('line', 'discount', 'opening', 'fix')),
  add column item text,
  add column qty int not null default 1 check (qty between 1 and 999),
  add column unit_toman bigint check (unit_toman > 0),
  add column why text,
  -- The line it takes from, and the line it puts right. No foreign key: the other copy may send them in any order.
  add column against uuid,
  add column corrects uuid,
  add column approved_by uuid references clinic.staff (id),
  add column import_id uuid references clinic.imports (id),
  add constraint charges_toman_check check (toman <> 0 and (kind <> 'line' or toman > 0) and (kind <> 'discount' or toman < 0));
create index charges_by_visit on clinic.charges (visit_id) where visit_id is not null;

alter table clinic.payments
  add column account_id uuid references clinic.accounts (id),
  -- The tracking number on the slip or in the bank's message.
  add column ref text check (char_length(ref) <= 40),
  add column receipt_id uuid references clinic.receipts (id),
  add column refund_of uuid,
  add column corrects uuid,
  add column agreement_id uuid references clinic.agreements (id),
  -- How much of it pays that agreement.
  add column agreed bigint not null default 0;
create index payments_by_receipt on clinic.payments (receipt_id) where receipt_id is not null;
create index payments_by_visit on clinic.payments (visit_id) where visit_id is not null;
create index payments_by_refund on clinic.payments (refund_of) where refund_of is not null;
create index payments_by_agreement on clinic.payments (agreement_id) where agreement_id is not null;

alter table clinic.expenses drop constraint expenses_kind_check;
alter table clinic.expenses drop constraint expenses_toman_check;
alter table clinic.expenses
  add constraint expenses_kind_check check (kind in ('rent', 'salary', 'stock', 'supplies', 'device', 'bills', 'ads', 'tax', 'bank', 'other')),
  add constraint expenses_toman_check check (toman > 0 or (toman < 0 and corrects is not null)),
  add column payee text check (char_length(payee) <= 80),
  add column account_id uuid references clinic.accounts (id),
  add column ref text check (char_length(ref) <= 40),
  add column paper_id uuid references clinic.papers (id),
  add column corrects uuid,
  add column import_id uuid references clinic.imports (id);
alter table clinic.obligations
  add column kind text check (kind in ('rent', 'salary', 'stock', 'supplies', 'device', 'bills', 'ads', 'tax', 'bank', 'other')),
  add column payee text check (char_length(payee) <= 80),
  add column account_id uuid references clinic.accounts (id);
-- What was paid for everything that came in this lot, so a treatment knows what its material cost.
alter table clinic.batches add column paid bigint check (paid >= 0);

-- Cash to the bank, money for the small-cash box, what the doctor took home (to nowhere) or put in (from nowhere).
create table clinic.transfers (
  id uuid primary key default gen_random_uuid(),
  from_id uuid references clinic.accounts (id),
  to_id uuid references clinic.accounts (id),
  day date not null,
  toman bigint not null check (toman > 0),
  ref text check (char_length(ref) <= 40),
  note text,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text,
  check (from_id is distinct from to_id)
);
create index transfers_by_day on clinic.transfers (day);
create trigger transfers_keep before update or delete on clinic.transfers for each row execute function clinic.keep();

-- The end of the day for each account. `closes` holds the one in force, `counts` every one that was ever made, so when both
-- copies closed a day while they were apart neither count is lost.
alter table clinic.closes add column parts jsonb not null default '{}';
create table clinic.counts (
  id uuid primary key default gen_random_uuid(),
  office text not null check (office in ('karaj', 'tehran')),
  day date not null,
  parts jsonb not null,
  note text,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now()
);
create index counts_by_day on clinic.counts (office, day, at desc);
create trigger counts_keep before update or delete on clinic.counts for each row execute function clinic.keep_whole();

-- A month that was closed. Nothing dated inside it can be written or crossed out any more.
create table clinic.month_closes (
  first date primary key,
  last date not null,
  numbers jsonb not null,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  check (last > first)
);
create function clinic.month_shut() returns trigger language plpgsql as $$
begin
  if current_setting('clinic.sync', true) = 'on' then return new; end if;
  -- Closing a month takes this lock alone, so it waits for everyone who is writing, and whoever comes after sees it closed.
  perform pg_advisory_xact_lock_shared(2105);
  if exists (select 1 from clinic.month_closes m where new.day between m.first and m.last) then
    raise exception 'this month is closed' using errcode = 'CM001', constraint = 'month_shut';
  end if;
  return new;
end $$;
create trigger month_shut before insert or update on clinic.charges for each row execute function clinic.month_shut();
create trigger month_shut before insert or update on clinic.payments for each row execute function clinic.month_shut();
create trigger month_shut before insert or update on clinic.expenses for each row execute function clinic.month_shut();
create trigger month_shut before insert or update on clinic.transfers for each row execute function clinic.month_shut();

-- What an assistant may not do alone waits here for the doctor.
create table clinic.money_asks (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('discount', 'expense', 'refund')),
  office text not null check (office in ('karaj', 'tehran')),
  patient_id uuid references clinic.patients (id),
  toman bigint not null check (toman > 0),
  why text not null,
  input jsonb not null,
  staff_id uuid not null references clinic.staff (id),
  at timestamptz not null default now(),
  state text not null default 'waiting' check (state in ('waiting', 'yes', 'no', 'ended')),
  closed_by uuid references clinic.staff (id),
  closed_at timestamptz
);
create index money_asks_waiting on clinic.money_asks (at) where state = 'waiting';

-- The bank's own lines. The id comes from what the line says, so a file read twice adds nothing.
create table clinic.bank_lines (
  id uuid primary key,
  account_id uuid not null references clinic.accounts (id),
  import_id uuid not null references clinic.imports (id),
  day date not null,
  clock text check (clock ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  toman bigint not null,
  -- Rials that do not make a toman, kept so nothing is rounded away in silence.
  odd smallint not null default 0 check (odd between -9 and 9),
  ref text,
  about text,
  state text not null default 'open' check (state in ('open', 'done', 'aside', 'undone')),
  why text,
  at timestamptz not null default now()
);
create index bank_lines_by_account on clinic.bank_lines (account_id, day);
create table clinic.matches (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references clinic.bank_lines (id),
  payment_id uuid references clinic.payments (id),
  expense_id uuid references clinic.expenses (id),
  transfer_id uuid references clinic.transfers (id),
  how text not null check (how in ('auto', 'hand')),
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text,
  check (num_nonnulls(payment_id, expense_id, transfer_id) = 1)
);
create index matches_by_line on clinic.matches (line_id) where void_at is null;
create unique index matches_payment on clinic.matches (payment_id) where void_at is null and payment_id is not null;
create unique index matches_expense on clinic.matches (expense_id) where void_at is null and expense_id is not null;
create unique index matches_transfer on clinic.matches (transfer_id) where void_at is null and transfer_id is not null;
create trigger matches_keep before update or delete on clinic.matches for each row execute function clinic.keep();

-- What is worth a look: crossed-out payments, refunds, large discounts, differences. No name and nothing about health.
create table clinic.money_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind ~ '^[a-z-]{2,20}$'),
  office text check (office in ('karaj', 'tehran')),
  toman bigint,
  day date not null,
  -- What it is about, so the same thing is told once.
  about text not null,
  link text not null default '/clinic/money',
  detail jsonb not null default '{}',
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  seen_at timestamptz,
  seen_by uuid references clinic.staff (id),
  unique (kind, about)
);
create index money_events_unseen on clinic.money_events (at desc) where seen_at is null;

-- A private address that ends by itself: one receipt for its patient, or one month for the accountant.
create table clinic.shares (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  kind text not null check (kind in ('receipt', 'month')),
  ref text not null,
  to_email text,
  until timestamptz not null,
  opens int not null default 0,
  opened_at timestamptz,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
-- The month in a few sentences, prepared by a model from the numbers with this mark. Each copy keeps its own.
create table clinic.month_words (
  first date primary key,
  mark text not null,
  lines jsonb not null,
  at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['accounts', 'receipts', 'agreements', 'imports', 'papers', 'transfers', 'counts', 'money_asks', 'bank_lines', 'matches', 'money_events'] loop
    execute format('create trigger stamp after insert or update on clinic.%I for each row execute function clinic.stamp(''id'')', t);
  end loop;
  foreach t in array array['accounts', 'receipts', 'agreements', 'imports', 'transfers', 'counts', 'month_closes', 'money_asks', 'bank_lines', 'matches', 'money_events', 'shares', 'expenses', 'obligations'] loop
    execute format('create trigger beat after insert or update or delete on clinic.%I for each statement execute function clinic.beat()', t);
  end loop;
end $$;
create trigger stamp after insert or update on clinic.month_closes for each row execute function clinic.stamp('first');
-- Limits, budgets, targets and the accountant's address hold in both copies.
create trigger stamp_new_finance after insert on clinic.settings for each row when (new.key = 'finance') execute function clinic.stamp('key');
create trigger stamp_finance after update on clinic.settings for each row when (new.key = 'finance' and new.value is distinct from old.value) execute function clinic.stamp('key');
