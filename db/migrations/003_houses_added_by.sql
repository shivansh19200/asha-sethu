-- Who created a house: the ASHA or her supervisor. Run once after 002.
alter table houses add column if not exists added_by text check (added_by in ('asha','supervisor'));
