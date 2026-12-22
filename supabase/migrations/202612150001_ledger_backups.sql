begin;

create table public.ledger_backups (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ledger text not null check (ledger in ('family', 'personal')),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  snapshot jsonb not null check (
    (jsonb_typeof(snapshot) = 'object'
      and snapshot ->> 'format' = 'rojnishi-backup'
      and snapshot ->> 'version' = '2'
      and snapshot ->> 'ledger' = ledger
      and jsonb_typeof(snapshot -> 'data') = 'object'
      and (snapshot -> 'data') ?& array[
        'categories', 'places', 'days', 'category_items', 'day_places', 'expenses', 'notes',
        'tasks', 'vehicle_records', 'recurring_expenses', 'ledger_movements', 'purchases', 'ledger_settings'
      ]) is true
  ),
  primary key (owner_id, ledger)
);

create function public.advance_ledger_backup_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

revoke all on function public.advance_ledger_backup_revision() from public, anon, authenticated;

create trigger advance_ledger_backup_revision
before update on public.ledger_backups
for each row execute function public.advance_ledger_backup_revision();

alter table public.ledger_backups enable row level security;
revoke all on public.ledger_backups from public, anon, authenticated;
grant select on public.ledger_backups to authenticated;
grant insert (ledger, snapshot) on public.ledger_backups to authenticated;
grant update (snapshot) on public.ledger_backups to authenticated;

create policy read_own_ledger_backups on public.ledger_backups
for select to authenticated using ((select auth.uid()) = owner_id);

create policy insert_own_ledger_backups on public.ledger_backups
for insert to authenticated with check ((select auth.uid()) = owner_id);

create policy update_own_ledger_backups on public.ledger_backups
for update to authenticated
using ((select auth.uid()) = owner_id)
with check ((select auth.uid()) = owner_id);

commit;
