-- The language someone booked in. The letters about their visit, and the page those letters lead to, speak it.
alter table clinic.visits add column lang text not null default 'fa' check (lang in ('fa', 'en'));
-- A letter waiting to go knows which way it is written.
alter table clinic.outbox add column lang text not null default 'fa' check (lang in ('fa', 'en'));
