begin;

create sequence public.ledger_task_revision;

create table public.ledger_tasks (
  owner_id uuid not null references auth.users(id) on delete cascade,
  ledger text not null check (ledger in ('family', 'personal')),
  sync_id text not null,
  change_id text not null,
  revision bigint not null default nextval('public.ledger_task_revision'),
  title text,
  start_date date,
  completed_date date,
  status text,
  deleted boolean not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, ledger, sync_id),
  check (deleted or (length(btrim(title)) > 0 and start_date is not null
    and status in ('pending', 'completed') and (status = 'completed') = (completed_date is not null)) is true)
);

create index ledger_tasks_feed on public.ledger_tasks (owner_id, ledger, revision);
alter table public.ledger_tasks enable row level security;
revoke all on public.ledger_tasks from public, anon, authenticated;
revoke all on sequence public.ledger_task_revision from public, anon, authenticated;
grant select on public.ledger_tasks to authenticated;
create policy read_own_ledger_tasks on public.ledger_tasks
  for select to authenticated using ((select auth.uid()) = owner_id);

create function public.sync_ledger_tasks(p_ledger text, p_cursor bigint, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_input jsonb;
  v_row public.ledger_tasks%rowtype;
  v_found boolean;
  v_sync_id text;
  v_change_id text;
  v_base bigint;
  v_deleted boolean;
  v_applied boolean;
  v_acks jsonb := '[]';
  v_feed jsonb;
  v_cursor bigint;
begin
  if v_owner is null then
    raise insufficient_privilege using message = 'Sign in to sync tasks';
  end if;
  if p_ledger is null or p_ledger not in ('family', 'personal') or p_cursor is null or p_cursor < 0
     or jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 100 then
    raise invalid_parameter_value using message = 'Invalid task sync batch';
  end if;

  -- Assign and read revisions in commit order within this account and ledger.
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || ':' || p_ledger, 0));

  for v_input in select value from jsonb_array_elements(p_changes)
  loop
    v_sync_id := v_input ->> 'sync_id';
    v_change_id := v_input ->> 'change_id';
    v_base := (v_input ->> 'base_revision')::bigint;
    v_deleted := (v_input ->> 'deleted')::boolean;
    if v_sync_id is null or v_sync_id !~ '^[0-9a-f-]{32,36}$'
       or v_change_id is null or v_change_id !~ '^[0-9a-f-]{32,36}$'
       or v_base is null or v_base < 0 or v_deleted is null then
      raise invalid_parameter_value using message = 'Invalid task change';
    end if;

    select * into v_row from public.ledger_tasks
      where owner_id = v_owner and ledger = p_ledger and sync_id = v_sync_id;
    v_found := found;
    v_applied := v_found and v_row.change_id = v_change_id;

    if not v_applied and coalesce(v_row.revision, 0) = v_base
       and (not coalesce(v_row.deleted, false) or v_deleted) then
      insert into public.ledger_tasks (
        owner_id, ledger, sync_id, change_id, title, start_date, completed_date, status, deleted
      ) values (
        v_owner, p_ledger, v_sync_id, v_change_id,
        case when not v_deleted then v_input ->> 'title' end,
        case when not v_deleted then (v_input ->> 'start_date')::date end,
        case when not v_deleted then (v_input ->> 'completed_date')::date end,
        case when not v_deleted then v_input ->> 'status' end,
        v_deleted
      ) on conflict (owner_id, ledger, sync_id) do update set
        change_id = excluded.change_id, title = excluded.title, start_date = excluded.start_date,
        completed_date = excluded.completed_date, status = excluded.status, deleted = excluded.deleted,
        revision = excluded.revision, updated_at = excluded.updated_at
      returning * into v_row;
      v_found := true;
      v_applied := true;
    end if;

    v_acks := v_acks || jsonb_build_array(jsonb_build_object(
      'sync_id', v_sync_id, 'change_id', v_change_id, 'applied', v_applied,
      'task', case when v_found then to_jsonb(v_row) - array['owner_id', 'ledger'] end
    ));
  end loop;

  select coalesce(jsonb_agg(to_jsonb(item) - array['owner_id', 'ledger'] order by item.revision), '[]'),
    coalesce(max(item.revision), p_cursor)
  into v_feed, v_cursor
  from (
    select * from public.ledger_tasks
    where owner_id = v_owner and ledger = p_ledger and revision > p_cursor
    order by revision limit 200
  ) item;

  return jsonb_build_object('acks', v_acks, 'changes', v_feed, 'cursor', v_cursor);
end;
$$;

revoke all on function public.sync_ledger_tasks(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.sync_ledger_tasks(text, bigint, jsonb) to authenticated;

commit;
