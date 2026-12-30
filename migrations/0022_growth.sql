-- Growth: how people find the clinic, groups she names herself, letters that go in one person's own time, a time offered
-- to whoever it suits, and a calendar of what is published.

-- How someone found us. On a visit: what led to that one booking. On a person: the first of them, or what they said at the desk.
alter table clinic.visits add column found text check (found ~ '^[a-z]{3,12}$');
alter table clinic.patients add column found text check (found ~ '^[a-z]{3,12}$'), add column found_by uuid references clinic.staff (id), add column found_at timestamptz;

-- The public site, counted by the day. A page, a kind of place people came from, a step, and a sum: nothing about anyone.
create table clinic.site_days (
  day date not null,
  page text not null check (page ~ '^/[a-z0-9/-]{0,79}$'),
  source text not null check (source ~ '^[a-z]{3,12}$'),
  step text not null check (step in ('visit', 'view', 'open', 'time', 'sent', 'ask')),
  n int not null default 0 check (n >= 0),
  primary key (day, page, source, step)
);

-- A group she put together herself. Only its conditions are kept; who is in it is worked out each time.
create table clinic.segments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  rules jsonb not null,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- What is planned for a day: a reel, a page, a story, a letter.
create table clinic.agenda (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  kind text not null check (kind in ('reel', 'story', 'piece', 'letter')),
  title text not null check (char_length(title) between 2 and 120),
  topic text check (topic ~ '^[a-z0-9-]{2,40}$'),
  done_at timestamptz,
  piece_id uuid references clinic.pieces (id) on delete set null,
  campaign_id uuid references clinic.campaigns (id) on delete set null,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index agenda_by_day on clinic.agenda (day);

-- A time offered to someone who had not asked for one. The row holds for that time alone (the id of a row in freed; not a
-- foreign key, because the two tables already point at each other and a copy has to be put back in some order).
alter table clinic.waitlist add column only_for uuid;
-- A time nobody gave up: it was empty, and was offered. The desk is not told that it "opened".
alter table clinic.freed add column offered boolean not null default false;

-- A campaign that keeps going has become a journey: up to three letters, and someone may go through it again another year.
-- Rows that are already there, and the ones that are running, stay what they are: journeys of one letter.
alter table clinic.campaigns drop constraint campaigns_kind_check;
alter table clinic.campaigns add constraint campaigns_kind_check check (kind in ('due', 'lapsed', 'second', 'quiet', 'season', 'read', 'friends', 'group', 'welcome', 'late', 'birthday', 'friend'));
alter table clinic.campaigns add column steps jsonb not null default '[]';
alter table clinic.campaign_people
  add column pass int not null default 1 check (pass > 0),
  add column step int not null default 1 check (step between 1 and 3),
  -- The day of the next letter, while there is one to come.
  add column next_at date,
  add column last_at timestamptz,
  add column over_at timestamptz,
  add column over_why text check (over_why ~ '^[a-z-]{2,24}$');
alter table clinic.campaign_people drop constraint campaign_people_pkey;
alter table clinic.campaign_people add primary key (campaign_id, patient_id, pass);
create index campaign_people_next on clinic.campaign_people (next_at) where next_at is not null;

-- They booked, they wrote, or something is wrong: the letters that invite them end there, also the one that waits for ten
-- o'clock. Kept here so that it holds however it happened: at the desk, on the site, by an agent, or in the office without internet.
create function clinic.letters_over(who uuid[], reason text) returns void language plpgsql as $$
declare k text;
begin
  for k in update clinic.campaign_people x set over_at = now(), over_why = reason, next_at = null
      from clinic.campaigns c where c.id = x.campaign_id and (c.standing or c.kind in ('quiet', 'group'))
        and x.patient_id = any(who) and x.arm = 'sent' and x.over_at is null and coalesce(x.last_at, x.at) > now() - interval '60 days' returning x.key
  loop
    perform clinic.settle('letter:' || k, null, reason);
  end loop;
end $$;
create function clinic.visit_ends_letters() returns trigger language plpgsql as $$
begin
  if new.status in ('new', 'confirmed', 'arrived') and new.day >= (now() at time zone 'Asia/Tehran')::date and (tg_op = 'INSERT' or old.status not in ('new', 'confirmed', 'arrived') or old.patient_id is distinct from new.patient_id) then
    -- A number belongs to a family. When one of them books, the others are not pressed on that same day either.
    perform clinic.letters_over(array(select id from clinic.patients where id = new.patient_id or mobile = new.mobile), 'booked');
  end if;
  return null;
end $$;
create trigger letters_end after insert or update of status, patient_id on clinic.visits for each row execute function clinic.visit_ends_letters();
create function clinic.word_ends_letters() returns trigger language plpgsql as $$
begin
  if new.patient_id is not null then perform clinic.letters_over(array[new.patient_id], 'answered'); end if;
  return null;
end $$;
create trigger letters_end after insert on clinic.messages for each row execute function clinic.word_ends_letters();
create trigger letters_end after insert on clinic.checkins for each row when (new.feeling <> 'fine') execute function clinic.word_ends_letters();
create function clinic.no_ends_letters() returns trigger language plpgsql as $$ begin perform clinic.letters_over(array[new.id], 'no-consent'); return null; end $$;
create trigger letters_end after update of news on clinic.patients for each row when (old.news and not new.news) execute function clinic.no_ends_letters();

-- Open screens hear of a change. The site's counts are left out: a visitor on the site is no news for anyone's screen.
do $$ declare t text; begin
  foreach t in array array['segments', 'agenda'] loop
    execute format('create trigger beat after insert or update or delete on clinic.%I for each statement execute function clinic.beat()', t);
  end loop;
end $$;
