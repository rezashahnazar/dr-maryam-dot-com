-- A number that moves whenever something on the clinic's screens changes, so an open screen can ask one cheap question
-- ("has it moved?") every few seconds and read everything again only when it has. A sequence takes no lock.
create sequence clinic.pulse;
create function clinic.beat() returns trigger language plpgsql as $$ begin perform nextval('clinic.pulse'); return null; end $$;
do $$ declare t text; begin
  foreach t in array array['visits', 'patients', 'messages', 'charges', 'payments', 'closes', 'returns', 'treatments', 'batches', 'stock_moves', 'notes', 'checkins', 'followups', 'loose_ends', 'plans', 'waitlist', 'freed', 'settings', 'hours', 'closures', 'staff_offices', 'prices', 'pieces', 'invites'] loop
    if to_regclass('clinic.' || t) is not null then
      execute format('create trigger beat after insert or update or delete on clinic.%I for each statement execute function clinic.beat()', t);
    end if;
  end loop;
end $$;

-- One answer for one press of a button. A phone that lost the answer on the way may ask again with the same key, and hears
-- what happened the first time instead of doing it twice.
create table clinic.once (
  key uuid primary key,
  staff_id uuid not null references clinic.staff (id) on delete cascade,
  at timestamptz not null default now(),
  answer jsonb
);
create index on clinic.once (at);
