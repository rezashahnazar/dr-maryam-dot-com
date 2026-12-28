-- What only the doctor can settle, and how she settled it. One row for each question; her last answer stands.
create table clinic.decisions (
  topic text primary key check (topic ~ '^[a-z]{3,20}$'),
  choice text not null check (choice ~ '^[a-z]{2,20}$'),
  note text check (char_length(note) <= 2000),
  staff_id uuid references clinic.staff (id),
  at timestamptz not null default now(),
  -- When the text she asked to change has been changed, she is asked to look again.
  handled_at timestamptz,
  handled_by uuid references clinic.staff (id)
);
create trigger stamp after insert or update on clinic.decisions for each row execute function clinic.stamp('topic');
create trigger beat after insert or update or delete on clinic.decisions for each statement execute function clinic.beat();

-- Facts about the practice that only she knows hold in both copies.
create trigger stamp_new_facts after insert on clinic.settings for each row when (new.key = 'facts') execute function clinic.stamp('key');
create trigger stamp_facts after update on clinic.settings for each row when (new.key = 'facts' and new.value is distinct from old.value) execute function clinic.stamp('key');

-- An invitation now lasts a week. The ones already on their way get the same.
update clinic.invites set until = now() + interval '7 days';
