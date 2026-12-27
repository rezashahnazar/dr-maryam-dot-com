-- An invitation holds only what the person inviting knows. The rest is written by whoever accepts it.
create table clinic.invites (
  id uuid primary key default gen_random_uuid(),
  email text unique check (email = lower(email)),
  role text not null check (role in ('doctor', 'assistant', 'admin')),
  offices text[] not null check (offices <@ array['karaj', 'tehran']),
  token_hash text not null unique,
  until timestamptz not null,
  created_by uuid references clinic.staff (id),
  created_at timestamptz not null default now()
);

-- Which news reaches this person by email: warnings, and what happens in each office. Several people can share an office.
alter table clinic.staff add column alerts text[] not null default '{}' check (alerts <@ array['doctor', 'karaj', 'tehran']);
update clinic.staff set alerts = case role when 'assistant' then offices when 'doctor' then array['doctor'] else '{}' end;
update clinic.staff s set alerts = (select array_agg(distinct x) from unnest(s.alerts || n.keys) x)
  from (select lower(e.value) as email, array_agg(e.key) as keys from clinic.settings t, jsonb_each_text(t.value) e where t.key = 'notify' group by 1) n
  where n.email = s.email;
delete from clinic.settings where key = 'notify';

-- Held for a moment while one person's answer is on its way, so that a colleague does not send another.
alter table clinic.messages add column claimed_at timestamptz;
