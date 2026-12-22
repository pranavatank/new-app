begin;
create table public.families (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade
);
create table public.family_members (
 family_id uuid not null references public.families(id) on delete cascade,
 user_id uuid not null unique references auth.users(id) on delete cascade,
 display_name text check (char_length(display_name) between 1 and 50),
 primary key(family_id,user_id)
);
create table public.family_invites (
 token uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 expires_at timestamptz not null default now()+interval '24 hours'
);
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invites enable row level security;
revoke all on public.families,public.family_members,public.family_invites from public,anon,authenticated;
create function public.get_family_context() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('id', f.id,'isOwner',f.owner_id=auth.uid(),'members',
 (select jsonb_agg(jsonb_build_object('id',m.user_id,'name',m.display_name,'isOwner',m.user_id=f.owner_id) order by (m.user_id=f.owner_id) desc,m.user_id)
 from public.family_members m where m.family_id=f.id))
 from public.families f join public.family_members m on m.family_id=f.id where m.user_id=auth.uid()
$$;
create function public.create_family() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); f uuid;
begin
 if u is null then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,1));
 if exists(select 1 from public.family_members where user_id=u) then return public.get_family_context(); end if;
 insert into public.families(owner_id) values(u) returning id into f;
 insert into public.family_members(family_id,user_id) values(f,u);
 return public.get_family_context();
end $$;
create function public.create_family_invite(p_family_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare t uuid;
begin
 if auth.uid() is null or not exists(select 1 from public.families where id=p_family_id and owner_id=auth.uid()) then raise insufficient_privilege; end if;
 insert into public.family_invites(family_id) values(p_family_id) returning token into t;
 return t::text;
end $$;
create function public.accept_family_invite(p_token text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); f uuid;
begin
 if u is null then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,1));
 if exists(select 1 from public.family_members where user_id=u) then raise exception 'Already in a family'; end if;
 delete from public.family_invites where token=p_token::uuid and expires_at>now() returning family_id into f;
 if f is null then raise exception 'Invalid or expired invitation'; end if;
 insert into public.family_members(family_id,user_id) values(f,u);
 return public.get_family_context();
end $$;
create function public.set_family_display_name(p_name text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_name is null or char_length(btrim(p_name)) not between 1 and 50 then raise invalid_parameter_value; end if;
 update public.family_members set display_name=btrim(p_name) where user_id=auth.uid();
 if not found then raise insufficient_privilege; end if;
 return public.get_family_context();
end $$;
create sequence public.family_task_revision;
create table public.family_tasks (
 family_id uuid not null references public.families(id) on delete cascade,
 sync_id text not null, change_id text not null,
 revision bigint not null default nextval('public.family_task_revision'),
 title text, start_date date, completed_date date, status text, assignee_id uuid references auth.users(id),
 deleted boolean not null, updated_at timestamptz not null default clock_timestamp(),
 primary key(family_id,sync_id),
 check(deleted or (length(btrim(title))>0 and start_date is not null and status in ('pending','completed') and (status='completed')=(completed_date is not null) and assignee_id is not null) is true)
);
create index family_tasks_feed on public.family_tasks(family_id,revision);
alter table public.family_tasks enable row level security;
revoke all on public.family_tasks from public,anon,authenticated;
revoke all on sequence public.family_task_revision from public,anon,authenticated;

create function public.sync_family_tasks(p_family_id uuid, p_cursor bigint, p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_input jsonb;
  v_row public.family_tasks%rowtype;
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
  if p_family_id is null or not exists (select 1 from public.family_members where family_id=p_family_id and user_id=v_owner) then
    raise insufficient_privilege using message = 'Family membership required';
  end if;
  if p_cursor is null or p_cursor < 0
     or jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 100 then
    raise invalid_parameter_value using message = 'Invalid task sync batch';
  end if;

  -- Assign and read revisions in commit order within this account and ledger.
  perform pg_advisory_xact_lock(hashtextextended(p_family_id::text, 0));

  for v_input in select value from jsonb_array_elements(p_changes)
  loop
    v_sync_id := v_input ->> 'sync_id';
    v_change_id := v_input ->> 'change_id';
    v_base := (v_input ->> 'base_revision')::bigint;
    v_deleted := (v_input ->> 'deleted')::boolean;
    if not v_deleted and not exists (select 1 from public.family_members where family_id=p_family_id and user_id=(v_input->>'assignee_id')::uuid) then
      raise invalid_parameter_value using message = 'Assignee must be a family member';
    end if;
    if v_sync_id is null or v_sync_id !~ '^[0-9a-f-]{32,36}$'
       or v_change_id is null or v_change_id !~ '^[0-9a-f-]{32,36}$'
       or v_base is null or v_base < 0 or v_deleted is null then
      raise invalid_parameter_value using message = 'Invalid task change';
    end if;

    select * into v_row from public.family_tasks
      where family_id = p_family_id and sync_id = v_sync_id;
    v_found := found;
    v_applied := v_found and v_row.change_id = v_change_id;

    if not v_applied and coalesce(v_row.revision, 0) = v_base
       and (not coalesce(v_row.deleted, false) or v_deleted) then
      insert into public.family_tasks (
        family_id, sync_id, change_id, title, start_date, completed_date, status, assignee_id, deleted
      ) values (
        p_family_id, v_sync_id, v_change_id,
        case when not v_deleted then v_input ->> 'title' end,
        case when not v_deleted then (v_input ->> 'start_date')::date end,
        case when not v_deleted then (v_input ->> 'completed_date')::date end,
        case when not v_deleted then v_input ->> 'status' end,
        case when not v_deleted then (v_input ->> 'assignee_id')::uuid end,
        v_deleted
      ) on conflict (family_id, sync_id) do update set
        change_id = excluded.change_id, title = excluded.title, start_date = excluded.start_date,
        completed_date = excluded.completed_date, status = excluded.status, assignee_id = excluded.assignee_id, deleted = excluded.deleted,
        revision = excluded.revision, updated_at = excluded.updated_at
      returning * into v_row;
      v_found := true;
      v_applied := true;
    end if;

    v_acks := v_acks || jsonb_build_array(jsonb_build_object(
      'sync_id', v_sync_id, 'change_id', v_change_id, 'applied', v_applied,
      'task', case when v_found then to_jsonb(v_row) - array['family_id'] end
    ));
  end loop;

  select coalesce(jsonb_agg(to_jsonb(item) - array['family_id'] order by item.revision), '[]'),
    coalesce(max(item.revision), p_cursor)
  into v_feed, v_cursor
  from (
    select * from public.family_tasks
    where family_id = p_family_id and revision > p_cursor
    order by revision limit 200
  ) item;

  return jsonb_build_object('acks', v_acks, 'changes', v_feed, 'cursor', v_cursor);
end;
$$;


revoke all on function public.get_family_context(),public.create_family(),public.create_family_invite(uuid),public.accept_family_invite(text),public.set_family_display_name(text),public.sync_family_tasks(uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.get_family_context(),public.create_family(),public.create_family_invite(uuid),public.accept_family_invite(text),public.set_family_display_name(text),public.sync_family_tasks(uuid,bigint,jsonb) to authenticated;
commit;
