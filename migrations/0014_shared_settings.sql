-- What the doctor switches on or writes once holds in both copies: the club's rules, the parts of the assistant that are
-- on, booking, review letters. Each copy keeps the rest to itself: its own name, how far it has read, a messenger's key.
create trigger stamp_new after insert on clinic.settings for each row
  when (new.key in ('club', 'ai', 'booking', 'online', 'reviews', 'guide', 'agents')) execute function clinic.stamp('key');
create trigger stamp after update on clinic.settings for each row
  when (new.key in ('club', 'ai', 'booking', 'online', 'reviews', 'guide', 'agents') and new.value is distinct from old.value) execute function clinic.stamp('key');
insert into clinic.stamps (tbl, key, at)
  select 'settings', key, at from clinic.settings where key in ('club', 'ai', 'booking', 'online', 'reviews', 'guide', 'agents')
  on conflict do nothing;
