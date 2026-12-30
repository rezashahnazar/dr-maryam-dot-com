-- Everything the clinic tells anyone: one row for one thing told to one person, and one row for each way it could go,
-- with what became of it and why. Each copy of the clinic keeps its own; an office computer tells nobody outside it.
create sequence clinic.told;

create table clinic.notices (
  id uuid primary key default gen_random_uuid(),
  event text not null check (event ~ '^[a-z]{2,16}([.][a-z_]{2,20})?$'),
  kind text not null check (kind in ('now', 'know', 'care', 'news')),
  -- staff:…, patient:…, visit:… for someone without a record yet, or mail:… for an address alone
  person text not null check (char_length(person) between 5 and 80),
  staff_id uuid references clinic.staff (id) on delete cascade,
  patient_id uuid references clinic.patients (id) on delete cascade,
  visit_id uuid references clinic.visits (id) on delete cascade,
  office text check (office in ('karaj', 'tehran')),
  -- What it is about, such as visit:<id>.
  about text check (about ~ '^[a-z]{2,12}:[A-Za-z0-9:_-]{1,80}$'),
  -- The same thing is told once while it holds.
  key text not null,
  title text not null check (char_length(title) <= 160),
  line text not null default '' check (char_length(line) <= 400),
  href text not null default '/' check (href ~ '^/([^/\\]|$)'),
  -- How often it was asked for again and not told again.
  again int not null default 0,
  -- When it is first shown, and until when it is of any use.
  at timestamptz not null default now(),
  until timestamptz,
  made_at timestamptz not null default now(),
  seen_at timestamptz,
  opened_at timestamptz,
  settled_at timestamptz,
  settled_why text,
  touched bigint not null default 0
);
create unique index notices_once on clinic.notices (key) where settled_at is null;
create index notices_by_person on clinic.notices (person, touched desc);
create index notices_about on clinic.notices (about) where settled_at is null and about is not null;
create index notices_by_day on clinic.notices (made_at);
create index notices_by_visit on clinic.notices (visit_id) where visit_id is not null;
create index notices_by_patient on clinic.notices (patient_id) where patient_id is not null;

create table clinic.notice_sends (
  -- For a letter this is also the id of its row in the outbox.
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null references clinic.notices (id) on delete cascade,
  medium text not null check (medium ~ '^[a-z]{2,12}$'),
  place smallint not null default 0,
  -- waiting: will go at send_at. held: goes if the one before it cannot. skipped and dropped never went, and why says why.
  state text not null check (state in ('waiting', 'held', 'sending', 'sent', 'reached', 'opened', 'failed', 'skipped', 'dropped')),
  why text check (why ~ '^[a-z-]{2,24}$'),
  -- The words of a letter that is held back, until it is needed.
  words jsonb,
  send_at timestamptz not null default now(),
  tries int not null default 0,
  claimed_at timestamptz,
  ref text,
  usd numeric(12, 6) not null default 0,
  at timestamptz not null default now(),
  unique (notice_id, medium)
);
create index sends_due on clinic.notice_sends (send_at) where state in ('waiting', 'sending');
create index sends_by_day on clinic.notice_sends (at);

-- A browser that agreed to be told. The address in it is a secret: whoever has it and our key can ring that device.
create table clinic.pushes (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid references clinic.staff (id) on delete cascade,
  patient_id uuid references clinic.patients (id) on delete cascade,
  -- Someone who booked and has no record yet. When they get one, this follows them.
  visit_id uuid references clinic.visits (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  -- The public half of the key it was made with.
  made_with text not null,
  label text not null default '' check (char_length(label) <= 60),
  lang text not null default 'fa' check (lang in ('fa', 'en')),
  -- On a computer that several people use it holds only while this one is signed in.
  session_hash text,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  ended_at timestamptz,
  why text,
  check (num_nonnulls(staff_id, patient_id, visit_id) >= 1)
);
create index pushes_by_staff on clinic.pushes (staff_id) where ended_at is null;
create index pushes_by_patient on clinic.pushes (patient_id) where ended_at is null;
create index pushes_by_visit on clinic.pushes (visit_id) where ended_at is null;

-- What each person chose, and when their screen was last open.
create table clinic.notice_prefs (
  person text primary key check (char_length(person) between 5 and 80),
  value jsonb not null default '{}',
  at timestamptz not null default now(),
  here_at timestamptz
);

-- An answer the office writes to a question from someone's own page.
alter table clinic.checkins add column reply text check (char_length(reply) <= 2000);
alter table clinic.checkins add column replied_at timestamptz;

-- Every kind of letter the engine may write. The list of events is in the code.
alter table clinic.outbox drop constraint if exists outbox_kind_check;
alter table clinic.outbox add constraint outbox_kind_check check (kind ~ '^[a-z]{2,20}$');
-- Where its reader chooses what we may write about. It stands small below the letter and is no part of its words.
alter table clinic.outbox add column choices text;
create index if not exists outbox_by_provider on clinic.outbox (provider_id) where provider_id is not null;
create index if not exists outbox_by_email on clinic.outbox (email);

-- Open screens ask one cheap question: has this number moved?
create function clinic.touch() returns trigger language plpgsql as $$ begin new.touched := nextval('clinic.told'); return new; end $$;
create trigger touch before insert or update on clinic.notices for each row execute function clinic.touch();

-- The matter is over: whatever still waits does not go, and what was shown leaves every list. Done here, so that it holds
-- however the matter ended: by hand, by an agent, or by a row that came from an office computer.
create function clinic.settle(what text, only_events text[], reason text) returns void language plpgsql as $$
declare ids uuid[];
begin
  with done as (update clinic.notices set settled_at = now(), settled_why = reason
    where about = what and settled_at is null and (only_events is null or event = any(only_events)) returning id)
  select array_agg(id) into ids from done;
  if ids is null then return; end if;
  -- A letter whose hour has already come has gone, even if nobody has written that down yet.
  update clinic.notice_sends s set state = 'dropped', why = reason, words = null, at = now() where s.notice_id = any(ids)
    and (s.state = 'held' or (s.state = 'waiting' and not exists (select 1 from clinic.outbox o where o.id = s.id and o.status = 'handed' and o.send_at <= now())));
  update clinic.outbox o set status = 'dropped' from clinic.notice_sends s
    where s.notice_id = any(ids) and s.id = o.id and (o.status = 'waiting' or (o.status = 'handed' and o.send_at > now()));
end $$;

-- What became of a letter is written in the outbox by whoever hands it over. This keeps the two lists the same.
create function clinic.mirror_letter() returns trigger language plpgsql as $$
begin
  update clinic.notice_sends set
    state = case new.status when 'handed' then case when new.send_at > now() + interval '1 minute' then 'waiting' else 'sent' end when 'failed' then 'failed' when 'dropped' then 'dropped' else 'waiting' end,
    why = case new.status when 'handed' then case when new.send_at > now() + interval '1 minute' then 'handed' end when 'failed' then case when new.problem in ('late', 'bounced') then new.problem else 'refused' end when 'dropped' then case when why is null or why in ('handed', 'again', 'quiet') then 'over' else why end else case when new.tries > 0 then 'again' end end,
    tries = new.tries, ref = new.provider_id, send_at = new.send_at, at = now()
    where id = new.id and state not in ('reached', 'opened');
  return null;
end $$;
create trigger mirror after update on clinic.outbox for each row when (old.status is distinct from new.status or old.tries is distinct from new.tries) execute function clinic.mirror_letter();

create function clinic.visit_told() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    if old.status = 'new' then perform clinic.settle('visit:' || new.id, array['visit.asked'], 'handled'); end if;
    -- They stand at the desk, so the phone that was given with this visit is surely theirs.
    if new.status in ('arrived', 'done') and new.patient_id is not null then update clinic.pushes set patient_id = new.patient_id where visit_id = new.id and patient_id is null; end if;
    if new.status in ('arrived', 'done', 'missed') then perform clinic.settle('visit:' || new.id, array['visit.confirmed', 'visit.moved', 'visit.remind'], 'over'); end if;
  end if;
  -- Someone got a record. What they were told belongs to it from now on.
  if new.patient_id is distinct from old.patient_id and new.patient_id is not null then
    update clinic.notices set patient_id = new.patient_id, person = 'patient:' || new.patient_id where visit_id = new.id and staff_id is null;
    if new.status in ('arrived', 'done') then update clinic.pushes set patient_id = new.patient_id where visit_id = new.id and patient_id is null; end if;
  end if;
  return null;
end $$;
create trigger told after update on clinic.visits for each row when (old.status is distinct from new.status or old.patient_id is distinct from new.patient_id) execute function clinic.visit_told();

create function clinic.over() returns trigger language plpgsql as $$ begin perform clinic.settle(tg_argv[0] || ':' || new.id, null, tg_argv[1]); return null; end $$;
create trigger told after update on clinic.messages for each row when (old.status = 'open' and new.status = 'done') execute function clinic.over('message', 'answered');
create function clinic.handed_on() returns trigger language plpgsql as $$ begin perform clinic.settle('message:' || new.id, array[case when new.need = 'doctor' then 'message.new' else 'message.doctor' end], 'handled'); return null; end $$;
create trigger told_need after update on clinic.messages for each row when (old.need is distinct from new.need) execute function clinic.handed_on();
create trigger told after update on clinic.checkins for each row when (old.seen_at is null and new.seen_at is not null) execute function clinic.over('checkin', 'handled');
create trigger told after update on clinic.freed for each row when (old.taken_at is null and new.taken_at is not null) execute function clinic.over('freed', 'taken');
create trigger told after update on clinic.followups for each row when (old.status in ('open', 'sent') and new.status in ('answered', 'dropped')) execute function clinic.over('followup', 'answered');
create trigger told after update on clinic.plans for each row when (old.ended_at is null and new.ended_at is not null) execute function clinic.over('plan', 'over');
create trigger told after update on clinic.agent_asks for each row when (old.state = 'waiting' and new.state <> 'waiting') execute function clinic.over('ask', 'answered');

-- A no to news holds for what is already on its way, in every medium. A corrected address is where the rest goes.
create function clinic.patient_told() returns trigger language plpgsql as $$
declare r clinic.outbox; fresh uuid;
begin
  if old.news and not new.news then
    update clinic.notice_sends s set state = 'dropped', why = 'no-consent', words = null, at = now() from clinic.notices n
      where n.id = s.notice_id and n.patient_id = new.id and n.kind = 'news' and s.state in ('waiting', 'held')
        and not exists (select 1 from clinic.outbox o where o.id = s.id and o.status = 'handed' and o.send_at <= now());
    update clinic.outbox o set status = 'dropped' from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id
      where s.id = o.id and n.patient_id = new.id and n.kind = 'news' and (o.status = 'waiting' or (o.status = 'handed' and o.send_at > now()));
  end if;
  if old.email is distinct from new.email then
    for r in select o.* from clinic.outbox o join clinic.notice_sends s on s.id = o.id join clinic.notices n on n.id = s.notice_id
        where n.patient_id = new.id and o.email = old.email and (o.status = 'waiting' or (o.status = 'handed' and o.send_at > now())) loop
      if new.email is null then update clinic.outbox set status = 'dropped' where id = r.id;
      elsif r.status = 'waiting' then update clinic.outbox set email = new.email where id = r.id;
      else
        -- The mail service cannot send it somewhere else, so it is taken back and written again.
        fresh := gen_random_uuid();
        update clinic.outbox set status = 'dropped' where id = r.id;
        insert into clinic.outbox (id, kind, visit_id, email, subject, body, send_at, lang, campaign_id, choices) values (fresh, r.kind, r.visit_id, new.email, r.subject, r.body, r.send_at, r.lang, r.campaign_id, r.choices);
        update clinic.notice_sends set id = fresh, state = 'waiting', why = null, tries = 0, at = now() where id = r.id;
      end if;
    end loop;
  end if;
  return null;
end $$;
create trigger told after update on clinic.patients for each row when (old.news is distinct from new.news or old.email is distinct from new.email) execute function clinic.patient_told();

-- Someone's record is removed while something waits for them. Their notices go with them; a letter already with the mail
-- service stays as an empty row until it has been taken back.
create function clinic.patient_gone() returns trigger language plpgsql as $$
begin
  update clinic.outbox o set status = case when o.status in ('waiting', 'handed') and (o.status = 'waiting' or o.send_at > now()) then 'dropped' else o.status end, email = '', subject = '', body = ''
    from clinic.notice_sends s join clinic.notices n on n.id = s.notice_id where s.id = o.id and n.patient_id = old.id;
  return old;
end $$;
create trigger told_gone before delete on clinic.patients for each row execute function clinic.patient_gone();

-- What the doctor sets for messages holds in both copies.
create trigger stamp_new_notices after insert on clinic.settings for each row when (new.key = 'notices') execute function clinic.stamp('key');
create trigger stamp_notices after update on clinic.settings for each row when (new.key = 'notices' and new.value is distinct from old.value) execute function clinic.stamp('key');
