-- What each person has been shown: when they were welcomed, which guides they finished, whether the first steps are put away.
alter table clinic.staff add column guides jsonb not null default '{}';
