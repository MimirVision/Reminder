-- Quiet places and quiet to-dos: a to-do can sit at a place without ringing when you get there ("no ping"), and a whole place can be
-- marked quiet (a list of house jobs kept at Home that never rings on arrival). "When I leave" to-dos still ring. Safe to run more than once.
alter table public.places add column if not exists silent boolean not null default false;

alter table public.memories drop constraint if exists memories_place_trigger_valid;
alter table public.memories add constraint memories_place_trigger_valid check (place_trigger in ('arrive', 'leave', 'none'));
