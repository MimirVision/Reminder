-- Ledger v7: årsoppgjør. One row per client and regnskapsår holds that year-end's plan and progress: the client's
-- profile (company form, audited, employees…), the state of each step, the checklist, the documents that belong to
-- it, the planned week and the notes. Its shape is the app's (src/lib/yearEnd.ts reads it defensively), so it is a
-- json object with a size limit. Additive only. Safe to run more than once.

create table if not exists public.ledger_year_ends (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.ledger_workspaces (id) on delete cascade,
  client_id uuid not null,
  year integer not null check (year between 2000 and 2100),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 200000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The client must be in the same workspace; its year-ends go with it.
  foreign key (client_id, workspace_id) references public.ledger_clients (id, workspace_id) on delete cascade,
  unique (workspace_id, client_id, year)
);
create index if not exists ledger_year_ends_workspace_year on public.ledger_year_ends (workspace_id, year);
create index if not exists ledger_year_ends_client on public.ledger_year_ends (client_id);

drop trigger if exists ledger_year_ends_touch on public.ledger_year_ends;
create trigger ledger_year_ends_touch before update on public.ledger_year_ends for each row execute function public.ledger_touch();

alter table public.ledger_year_ends enable row level security;
revoke all on public.ledger_year_ends from anon;
revoke all on public.ledger_year_ends from authenticated;
grant select, insert, update, delete on public.ledger_year_ends to authenticated;
drop policy if exists ledger_year_ends_select on public.ledger_year_ends;
create policy ledger_year_ends_select on public.ledger_year_ends for select to authenticated using (public.ledger_owns(workspace_id));
drop policy if exists ledger_year_ends_insert on public.ledger_year_ends;
create policy ledger_year_ends_insert on public.ledger_year_ends for insert to authenticated with check (public.ledger_owns(workspace_id));
drop policy if exists ledger_year_ends_update on public.ledger_year_ends;
create policy ledger_year_ends_update on public.ledger_year_ends for update to authenticated using (public.ledger_owns(workspace_id)) with check (public.ledger_owns(workspace_id));
drop policy if exists ledger_year_ends_delete on public.ledger_year_ends;
create policy ledger_year_ends_delete on public.ledger_year_ends for delete to authenticated using (public.ledger_owns(workspace_id));

-- Erasing a workspace erases its year-ends too.
create or replace function public.ledger_erase_workspace(p_confirm uuid) returns void
language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  select id into ws from public.ledger_workspaces where owner_id = auth.uid();
  if ws is null or ws <> p_confirm then raise exception 'ledger: confirmation does not match'; end if;
  delete from public.ledger_year_ends where workspace_id = ws;
  delete from public.ledger_meetings where workspace_id = ws;
  delete from public.ledger_reviews where workspace_id = ws;
  delete from public.ledger_occurrences where workspace_id = ws;
  delete from public.ledger_schedule_pauses where workspace_id = ws;
  delete from public.ledger_schedules where workspace_id = ws;
  delete from public.ledger_clients where workspace_id = ws;
  delete from public.ledger_activity where workspace_id = ws;
  delete from public.ledger_generation_runs where workspace_id = ws;
end $$;
revoke all on function public.ledger_erase_workspace(uuid) from public, anon;
grant execute on function public.ledger_erase_workspace(uuid) to authenticated;

create or replace function public.ledger_schema_version() returns integer language sql immutable as $$ select 7 $$;
grant execute on function public.ledger_schema_version() to authenticated;

notify pgrst, 'reload schema';
