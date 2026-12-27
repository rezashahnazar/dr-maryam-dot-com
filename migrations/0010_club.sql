-- The club. Credit is money the clinic owes back in kind: every toman of it has a source, a day it opens and a day it ends,
-- and nothing here is ever edited, only crossed out.
alter table clinic.payments drop constraint payments_method_check;
alter table clinic.payments add constraint payments_method_check check (method in ('pos', 'card', 'cash', 'credit'));

create table clinic.members (
  patient_id uuid primary key references clinic.patients (id),
  invite text not null unique check (invite ~ '^[a-z0-9]{6}$'),
  friend_of uuid references clinic.patients (id),
  born_month int check (born_month between 1 and 12),
  born_day int check (born_day between 1 and 31),
  joined_at timestamptz not null default now(),
  joined_by uuid references clinic.staff (id),
  left_at timestamptz,
  updated_at timestamptz not null default now(),
  check (friend_of <> patient_id),
  check ((born_month is null) = (born_day is null))
);
create table clinic.credits (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references clinic.patients (id),
  kind text not null check (kind in ('visit', 'welcome', 'birthday', 'friend', 'return', 'gift', 'card', 'campaign')),
  toman bigint not null check (toman > 0),
  opens date not null,
  ends date not null,
  payment_id uuid references clinic.payments (id),
  -- The one thing this was given for, so it is never given twice.
  tag text,
  why text,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text,
  check (ends >= opens)
);
create index credits_by_patient on clinic.credits (patient_id, ends);
create index credits_by_payment on clinic.credits (payment_id) where payment_id is not null;
create unique index credits_once on clinic.credits (patient_id, tag) where tag is not null and void_at is null;
create trigger credits_keep before update or delete on clinic.credits for each row execute function clinic.keep();
-- Where credit went: into a payment, or back to the clinic when the money it came from was returned.
create table clinic.credit_uses (
  id uuid primary key default gen_random_uuid(),
  credit_id uuid not null references clinic.credits (id),
  payment_id uuid not null references clinic.payments (id),
  toman bigint not null check (toman > 0),
  at timestamptz not null default now(),
  void_at timestamptz, void_by uuid references clinic.staff (id), void_why text
);
create index credit_uses_by_credit on clinic.credit_uses (credit_id);
create index credit_uses_by_payment on clinic.credit_uses (payment_id);
create trigger credit_uses_keep before update or delete on clinic.credit_uses for each row execute function clinic.keep();

-- Cards. The code is in the card's QR and chip, the number is printed on it. Neither says whose it is.
create table clinic.card_batches (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('member', 'gift')),
  design text not null,
  n int not null check (n between 1 and 1000),
  note text,
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now()
);
create table clinic.cards (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('digital', 'member', 'gift')),
  code text not null unique check (code ~ '^[a-z0-9]{12}$'),
  number text not null unique check (number ~ '^[0-9]{8}$'),
  batch_id uuid references clinic.card_batches (id),
  design text not null default '',
  state text not null default 'blank' check (state in ('blank', 'active', 'lost', 'ended')),
  patient_id uuid references clinic.patients (id),
  toman bigint check (toman > 0),
  given_at timestamptz,
  given_by uuid references clinic.staff (id),
  ended_at timestamptz,
  updated_at timestamptz not null default now()
);
create index cards_by_patient on clinic.cards (patient_id) where patient_id is not null;

-- Whether someone wants to hear from the clinic about anything but their own visits. Asked, never assumed.
alter table clinic.patients add column news boolean not null default false, add column news_at timestamptz;
alter table clinic.visits add column friend uuid references clinic.patients (id);

alter table clinic.outbox drop constraint outbox_kind_check;
alter table clinic.outbox add constraint outbox_kind_check check (kind in ('confirm', 'remind', 'cancel', 'office', 'doctor', 'digest', 'followup', 'sooner', 'review', 'club', 'campaign', 'code'));

do $$ declare t text; begin
  foreach t in array array['credits', 'credit_uses', 'card_batches', 'cards'] loop
    execute format('create trigger stamp after insert or update on clinic.%I for each row execute function clinic.stamp(''id'')', t);
  end loop;
  foreach t in array array['members', 'credits', 'credit_uses', 'cards'] loop
    execute format('create trigger beat after insert or update or delete on clinic.%I for each statement execute function clinic.beat()', t);
  end loop;
end $$;
create trigger stamp after insert or update on clinic.members for each row execute function clinic.stamp('patient_id');
