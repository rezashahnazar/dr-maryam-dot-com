-- What people ask her on the site, the subjects they follow, two people who come together, gifts, families, and what goes
-- to her own channels. That someone is a patient is private: nothing here puts one person in front of another unless that
-- person did it themself.

-- A question as it was asked, with names, numbers, addresses and links taken out. Nothing in it says who asked.
create table clinic.questions (
  id uuid primary key default gen_random_uuid(),
  body text not null check (char_length(body) between 5 and 800),
  topic text not null default 'skin' check (topic ~ '^[a-z]{2,12}$'),
  treatment text check (treatment ~ '^[a-z0-9-]{2,40}$'),
  -- aside: rude, or nothing in it to answer. joined: the same as another one, which answers for both.
  state text not null default 'new' check (state in ('new', 'answered', 'aside', 'joined')),
  same_as uuid references clinic.questions (id) on delete set null,
  -- How many people asked it.
  asks int not null default 1 check (asks > 0),
  -- What the site shows, once she has signed it.
  title text not null default '' check (char_length(title) <= 160),
  answer text not null default '' check (char_length(answer) <= 6000),
  slug text unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,60}$'),
  -- A model wrote the answer, and nobody has changed it yet.
  drafted boolean not null default false,
  doubts jsonb not null default '[]',
  -- What was made from the answer: the words of a reel, a caption.
  made jsonb not null default '{}',
  signed_by uuid references clinic.staff (id),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (published_at is null or (slug is not null and state = 'answered'))
);
create index questions_waiting on clinic.questions (created_at) where state = 'new';
create index questions_same on clinic.questions (same_as) where same_as is not null;
-- Where to write when it is answered. Kept apart from the words, and gone the moment the letter has been written.
create table clinic.askers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references clinic.questions (id) on delete cascade,
  email text not null check (char_length(email) <= 120),
  at timestamptz not null default now(),
  unique (question_id, email)
);

-- An address that wants to hear about one subject. It counts only once the link in the first letter was pressed.
create table clinic.followers (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) <= 120),
  topic text not null check (topic ~ '^[a-z]{2,12}$'),
  asked_at timestamptz not null default now(),
  confirmed_at timestamptz,
  left_at timestamptz,
  unique (email, topic)
);
create index followers_by_topic on clinic.followers (topic) where confirmed_at is not null and left_at is null;
create table clinic.topic_letters (
  follower_id uuid not null references clinic.followers (id) on delete cascade,
  -- piece:<id> or question:<id>
  item text not null check (item ~ '^[a-z]{2,12}:[0-9a-f-]{36}$'),
  at timestamptz not null default now(),
  primary key (follower_id, item)
);

-- One booking for two. The time beside the first visit is held for whoever gets the link, until they answer or it lapses.
create table clinic.pairs (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z0-9]{16,32}$'),
  first_visit uuid not null references clinic.visits (id) on delete cascade,
  second_visit uuid references clinic.visits (id) on delete set null,
  office text not null check (office in ('karaj', 'tehran')),
  day date not null,
  clock text not null check (clock ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  minutes int not null default 20 check (minutes between 5 and 240),
  -- The name the first one chose to be called by in the invitation.
  said_as text check (char_length(said_as) <= 40),
  state text not null default 'open' check (state in ('open', 'yes', 'no', 'ended')),
  until timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pairs_held on clinic.pairs (office, day) where state = 'open';
create index pairs_first on clinic.pairs (first_visit);
create index pairs_second on clinic.pairs (second_visit) where second_visit is not null;

-- A friend who was invited says themself whether the one who invited them may hear that they came.
alter table clinic.visits add column friend_ok boolean;
-- The name on an invitation, if its owner wants one there.
alter table clinic.members add column invite_as text check (char_length(invite_as) <= 40);

-- A gift card without plastic. Someone asks for it, pays at the desk, and it opens on the chosen day.
create table clinic.gifts (
  id uuid primary key default gen_random_uuid(),
  -- Two addresses: one for whoever gets it, one for whoever gives it.
  key text not null unique check (key ~ '^[a-z0-9]{16,32}$'),
  own text not null unique check (own ~ '^[a-z0-9]{16,32}$'),
  state text not null default 'asked' check (state in ('asked', 'paid', 'ended')),
  toman bigint not null check (toman > 0),
  design text not null default 'wine' check (design ~ '^[a-z]{2,20}$'),
  for_name text not null check (char_length(for_name) between 1 and 60),
  from_name text not null default '' check (char_length(from_name) <= 60),
  words text not null default '' check (char_length(words) <= 300),
  send_on date not null,
  to_email text check (char_length(to_email) <= 120),
  buyer_name text not null check (char_length(buyer_name) between 3 and 80),
  buyer_mobile text not null check (buyer_mobile ~ '^09[0-9]{9}$'),
  buyer_id uuid references clinic.patients (id) on delete set null,
  card_id uuid references clinic.cards (id),
  office text check (office in ('karaj', 'tehran')),
  paid_at timestamptz, paid_by uuid references clinic.staff (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (state in ('asked', 'ended') or card_id is not null)
);
create index gifts_open on clinic.gifts (send_on) where state in ('asked', 'paid');

-- One mobile that looks after the visits of a mother or a child. Only visits, never the record.
create table clinic.families (
  id uuid primary key default gen_random_uuid(),
  keeper_id uuid not null references clinic.patients (id) on delete cascade,
  member_id uuid not null references clinic.patients (id) on delete cascade,
  kind text not null check (kind in ('child', 'adult')),
  state text not null default 'asked' check (state in ('asked', 'on', 'no', 'ended')),
  asked_at timestamptz not null default now(),
  -- Whoever agreed: the person themself, or for a child someone at the desk.
  agreed_at timestamptz, agreed_by uuid references clinic.staff (id),
  ended_at timestamptz,
  updated_at timestamptz not null default now(),
  check (keeper_id <> member_id),
  check (kind = 'child' or agreed_by is null)
);
create unique index families_once on clinic.families (keeper_id, member_id) where state in ('asked', 'on');
create index families_by_member on clinic.families (member_id) where state in ('asked', 'on');

-- What goes to her own channels, at the hour she chose. She has read every word and seen the picture.
create table clinic.posts (
  id uuid primary key default gen_random_uuid(),
  about text not null check (about ~ '^[a-z]{2,12}:[0-9a-f-]{36}$'),
  channel text not null check (channel in ('telegram', 'bale')),
  words text not null check (char_length(words) between 3 and 1000),
  picture bytea,
  at timestamptz not null default now(),
  -- unsure: no answer came, so it may be there. A person looks before it goes again.
  state text not null default 'waiting' check (state in ('waiting', 'sending', 'sent', 'unsure', 'failed', 'off')),
  why text check (char_length(why) <= 200),
  tries int not null default 0,
  staff_id uuid references clinic.staff (id),
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index posts_one_waiting on clinic.posts (about, channel) where state in ('waiting', 'sending');
create index posts_due on clinic.posts (at) where state in ('waiting', 'sending');

-- A short link that belongs to one published page, so that what it brought is counted beside that page and not among the reels.
alter table clinic.links add column about text check (about ~ '^[a-z]{2,12}:[0-9a-f-]{36}$');
create unique index links_about on clinic.links (about) where about is not null;

-- The matter is over, so nobody is called for it any more.
create function clinic.community_told() returns trigger language plpgsql as $$
begin
  if new.state is distinct from old.state then
    if tg_table_name = 'questions' and old.state = 'new' then perform clinic.settle('question:' || new.id, array['question.new'], 'handled'); end if;
    if tg_table_name = 'gifts' and old.state = 'asked' then perform clinic.settle('gift:' || new.id, array['gift.asked'], 'handled'); end if;
    if tg_table_name = 'families' and old.state = 'asked' then perform clinic.settle('family:' || new.id, array['family.ask'], 'answered'); end if;
  end if;
  return null;
end $$;
create trigger told after update on clinic.questions for each row execute function clinic.community_told();
create trigger told after update on clinic.gifts for each row execute function clinic.community_told();
create trigger told after update on clinic.families for each row execute function clinic.community_told();

-- The first visit was cancelled or moved: the time beside it is free again, and the invitation no longer holds.
create function clinic.pair_over() returns trigger language plpgsql as $$
begin
  if new.status in ('cancelled', 'missed') or new.day is distinct from old.day or new.office is distinct from old.office or (old.clock is not null and new.clock is distinct from old.clock) then
    update clinic.pairs set state = 'ended', updated_at = now() where first_visit = new.id and state = 'open';
  end if;
  return null;
end $$;
create trigger pair_over after update on clinic.visits for each row when (old.status is distinct from new.status or old.day is distinct from new.day or old.clock is distinct from new.clock or old.office is distinct from new.office) execute function clinic.pair_over();

do $$ declare t text; begin
  -- Both copies hold what the desk works with. Letters and posts leave only from the one on the internet, so their lists stay there.
  foreach t in array array['questions', 'pairs', 'gifts', 'families'] loop
    execute format('create trigger stamp after insert or update on clinic.%I for each row execute function clinic.stamp(''id'')', t);
  end loop;
  foreach t in array array['questions', 'pairs', 'gifts', 'families', 'posts'] loop
    execute format('create trigger beat after insert or update or delete on clinic.%I for each statement execute function clinic.beat()', t);
  end loop;
end $$;
-- Which parts are open holds in both copies.
create trigger stamp_new_community after insert on clinic.settings for each row when (new.key = 'community') execute function clinic.stamp('key');
create trigger stamp_community after update on clinic.settings for each row when (new.key = 'community' and new.value is distinct from old.value) execute function clinic.stamp('key');
