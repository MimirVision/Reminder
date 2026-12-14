-- Ledger v8: Enhetsregisteret. A client can carry its organisasjonsnummer and a copy of the few public facts Ledger
-- uses from Brønnøysundregistrene: company form, VAT, employees, industry, the last filed accounts and who holds the
-- main roles (never birth dates). The app fetches them only when the user asks, sending nothing but the number.
-- Additive only. Safe to run more than once.

alter table public.ledger_clients add column if not exists org_number text;
alter table public.ledger_clients add column if not exists registry jsonb;

alter table public.ledger_clients drop constraint if exists ledger_clients_org_number;
alter table public.ledger_clients add constraint ledger_clients_org_number check (org_number is null or org_number ~ '^[0-9]{9}$');
alter table public.ledger_clients drop constraint if exists ledger_clients_registry;
alter table public.ledger_clients add constraint ledger_clients_registry check (
  registry is null or (jsonb_typeof(registry) = 'object' and octet_length(registry::text) <= 10000)
);

-- A new org number is an edit worth logging; a refreshed copy of the register is not.
create or replace function public.ledger_log_client() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.ledger_log(new.workspace_id, 'client', new.id, new.id, 'created', jsonb_build_object('name', new.name));
  elsif new.status is distinct from old.status then
    perform public.ledger_log(new.workspace_id, 'client', new.id, new.id, case new.status when 'archived' then 'archived' else 'reactivated' end, jsonb_build_object('name', new.name));
  elsif (new.name, new.reference, new.notes, new.contact_name, new.contact_email, new.contact_phone, new.org_number)
        is distinct from (old.name, old.reference, old.notes, old.contact_name, old.contact_email, old.contact_phone, old.org_number) then
    perform public.ledger_log(new.workspace_id, 'client', new.id, new.id, 'edited', jsonb_build_object('name', new.name));
  end if;
  return new;
end $$;

create or replace function public.ledger_schema_version() returns integer language sql immutable as $$ select 8 $$;
grant execute on function public.ledger_schema_version() to authenticated;

notify pgrst, 'reload schema';
