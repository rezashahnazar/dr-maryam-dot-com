-- Letters people write back to the clinic's own address.
alter table clinic.messages drop constraint messages_channel_check;
alter table clinic.messages add constraint messages_channel_check check (channel in ('instagram', 'telegram', 'bale', 'whatsapp', 'email', 'phone', 'page'));
