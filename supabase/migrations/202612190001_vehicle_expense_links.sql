begin;

-- Retain identity after deletion so old clients cannot resurrect one half.
create table public.ledger_vehicle_expense_pairs (
  namespace uuid not null,
  ledger text not null check (ledger in ('family','personal')),
  vehicle_id text not null,
  expense_id text not null,
  primary key(namespace,ledger,vehicle_id),
  unique(namespace,ledger,expense_id)
);
alter table public.ledger_vehicle_expense_pairs enable row level security;
revoke all on public.ledger_vehicle_expense_pairs from public,anon,authenticated;
insert into public.ledger_vehicle_expense_pairs(namespace,ledger,vehicle_id,expense_id)
select namespace,ledger,data->>'vehicle_record_id',sync_id from public.ledger_records
where table_name='expenses' and not deleted and data->>'vehicle_record_id' is not null;

-- Accept both the original expense payload and the linked vehicle payload.
-- Existing records stay unchanged. No historical aggregate is inferred to be a fill-up.
create or replace function public.valid_ledger_record(p_table text,p_id text,p_data jsonb,p_fields text[])
returns boolean language plpgsql immutable set search_path='' as $$
declare
  field text;
  value jsonb;
  text_value text;
  number_value numeric;
  nullable boolean;
begin
  if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>65536
     or not (p_data ?& p_fields)
     or exists(select 1 from jsonb_object_keys(p_data) k where not (k=any(p_fields))) then return false; end if;
  foreach field in array p_fields loop
    value := p_data->field;
    nullable := (p_table='expenses' and field in ('item_id','place_id','note','created_at','recurrence_key','vehicle_record_id'))
      or (p_table='recurring_expenses' and field in ('item_id','note'))
      or (p_table='purchases' and field='amount')
      or (p_table='ledger_settings' and field='value');
    if value='null'::jsonb then
      if not nullable then return false; end if;
      continue;
    end if;
    text_value := p_data->>field;
    if field in ('amount','deposit_today','liters','price_per_liter','reading','sort_order','is_active','is_favorite','day_of_month','day_of_week') then
      if jsonb_typeof(value)<>'number' then return false; end if;
      number_value := text_value::numeric;
      if abs(number_value)>1000000000000000 then return false; end if;
      if field in ('reading','sort_order','is_active','is_favorite','day_of_month','day_of_week')
         and not (p_table='vehicle_records' and field='reading') and trunc(number_value)<>number_value then return false; end if;
      if field in ('is_active','is_favorite') and number_value not in (0,1) then return false; end if;
      if field='day_of_month' and number_value not between 1 and 31 then return false; end if;
      if field='day_of_week' and number_value not between 0 and 7 then return false; end if;
    else
      if jsonb_typeof(value)<>'string' or length(text_value)>16000 then return false; end if;
      if field in ('day_id','category_id','item_id','place_id','vehicle_record_id') and
         (length(text_value) not between 1 and 1024 or text_value !~ '^[a-z0-9:_.-]+$') then return false; end if;
      if field in ('date','next_due_date') then
        if text_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or text_value::date::text<>text_value then return false; end if;
      end if;
      if field='icon_type' and text_value<>'emoji' then return false; end if;
      if field='recurrence_key' then
        if text_value !~ '^[a-z0-9:_.-]{1,1024}:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          or (right(text_value,10))::date::text<>right(text_value,10)
          or p_data->>'origin'<>'recurring' then return false; end if;
      end if;
      if field='icon' and (length(text_value)>32 or text_value ~ '[:/\\]') then return false; end if;
      if field='payment_type' and text_value not in ('cash','locker','online') then return false; end if;
      if field='frequency' and text_value not in ('weekly','monthly') then return false; end if;
      if p_table='ledger_movements' and (
        (field='kind' and text_value not in ('receipt','transfer')) or
        (field='direction' and text_value not in ('in','out')) or
        (field='account' and text_value not in ('wallet','locker'))) then return false; end if;
      if field in ('name','key') and length(btrim(text_value))=0 then return false; end if;
    end if;
  end loop;
  -- These keys have unique local SQLite constraints.
  if p_table='days' and p_id <> 'days:' || encode(convert_to(btrim(p_data->>'date'),'UTF8'),'hex') then return false; end if;
  if p_table='ledger_settings' and p_id <> 'ledger_settings:' || encode(convert_to(lower(btrim(p_data->>'key')),'UTF8'),'hex') then return false; end if;
  if p_table='day_places' and p_id <> 'day_places:' || (p_data->>'day_id') || ':' || (p_data->>'place_id') then return false; end if;
  if p_table='expenses' and p_data->>'recurrence_key' is not null
     and p_id <> 'occurrence:' || (p_data->>'recurrence_key') then return false; end if;
  if p_table='expenses' and p_data->>'vehicle_record_id' is not null and
     (p_data->>'origin' is distinct from 'vehicle' or p_data->>'recurrence_key' is not null) then return false; end if;
  if p_table='expenses' and p_data ? 'vehicle_record_id' and
     p_data->>'origin'='vehicle' and p_data->>'vehicle_record_id' is null then return false; end if;
  return true;
exception when others then return false;
end;
$$;
revoke all on function public.valid_ledger_record(text,text,jsonb,text[]) from public,anon,authenticated;

create or replace function public.sync_ledger_records_worker(p_namespace uuid,p_ledger text,p_cursor bigint,p_changes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_user uuid := auth.uid();
  v_input jsonb;
  v_row public.ledger_records%rowtype;
  v_table text;
  v_id text;
  v_change text;
  v_base bigint;
  v_deleted boolean;
  v_data jsonb;
  v_allowed text[];
  v_ref record;
  v_found boolean;
  v_applied boolean;
  v_blocked boolean;
  v_reason text;
  v_ack jsonb;
  v_acks jsonb := '[]';
  v_feed jsonb;
  v_cursor bigint;
begin
  if v_user is null or p_namespace is null or p_ledger is null or p_ledger not in ('family','personal') then
    raise insufficient_privilege using message='Sign in to sync this ledger';
  end if;
  if p_ledger='personal' and p_namespace<>v_user then
    raise insufficient_privilege using message='Personal ledger access denied';
  end if;
  if p_ledger='family' and not exists (
    select 1 from public.family_members where family_id=p_namespace and user_id=v_user
  ) then
    raise insufficient_privilege using message='Family ledger access denied';
  end if;
  if p_cursor is null or p_cursor< -1 or jsonb_typeof(p_changes) is distinct from 'array'
     or jsonb_array_length(p_changes)>100 then
    raise invalid_parameter_value using message='Invalid ledger batch';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_namespace::text || ':' || p_ledger,0));
  for v_input in select value from jsonb_array_elements(p_changes) loop
    v_reason := null;
    if jsonb_typeof(v_input) is distinct from 'object'
       or jsonb_typeof(v_input->'base_revision') is distinct from 'number'
       or coalesce(v_input->>'base_revision','') !~ '^[0-9]{1,15}$'
       or jsonb_typeof(v_input->'deleted') is distinct from 'boolean' then
      v_acks := v_acks || jsonb_build_array(jsonb_build_object(
        'sync_id',v_input->>'sync_id','change_id',v_input->>'change_id','applied',false,'reason','invalid','record',null));
      continue;
    end if;
    v_table := v_input->>'table_name';
    v_id := v_input->>'sync_id';
    v_change := v_input->>'change_id';
    v_base := (v_input->>'base_revision')::bigint;
    v_deleted := (v_input->>'deleted')::boolean;
    v_data := v_input->'data';
    v_allowed := case v_table
      when 'categories' then array['name','icon','icon_type','sort_order','is_active']
      when 'places' then array['name','icon','icon_type','is_favorite']
      when 'days' then array['date','deposit_today']
      when 'category_items' then array['category_id','name','icon','icon_type','is_active']
      when 'day_places' then array['day_id','place_id']
      when 'expenses' then case when v_data ? 'vehicle_record_id'
        then array['day_id','category_id','item_id','amount','payment_type','place_id','note','created_at','origin','recurrence_key','vehicle_record_id']
        else array['day_id','category_id','item_id','amount','payment_type','place_id','note','created_at','origin','recurrence_key'] end
      when 'notes' then array['day_id','text','mood','created_at']
      when 'vehicle_records' then array['date','reading','liters','price_per_liter','amount','payment_type','created_at']
      when 'recurring_expenses' then array['category_id','item_id','amount','payment_type','note','frequency','day_of_month','day_of_week','next_due_date','is_active','created_at']
      when 'ledger_movements' then array['day_id','kind','amount','direction','note','created_at','account']
      when 'purchases' then array['name','date','amount','shop','details','category']
      when 'ledger_settings' then array['key','value']
      else null end;
    if v_allowed is null or v_id is null or length(v_id)>1024 or v_id !~ '^[a-z0-9:_.-]+$'
       or v_change is null or v_change !~ '^[0-9a-f]{32}$' or v_base is null or v_base<0 or v_deleted is null then
      v_reason := 'invalid';
    end if;
    if not v_deleted and not public.valid_ledger_record(v_table,v_id,v_data,v_allowed) then
      v_reason := 'invalid';
    end if;
    if v_reason='invalid' then
      v_acks := v_acks || jsonb_build_array(jsonb_build_object(
        'sync_id',v_id,'change_id',v_change,'applied',false,'reason',v_reason,'record',null));
      continue;
    end if;
    select response into v_ack from public.ledger_record_receipts
      where namespace=p_namespace and ledger=p_ledger and change_id=v_change and sync_id=v_id;
    if found then
      v_acks := v_acks || jsonb_build_array(v_ack);
      continue;
    end if;
    select * into v_row from public.ledger_records
      where namespace=p_namespace and ledger=p_ledger and sync_id=v_id;
    v_found := found;
    if v_found and v_row.table_name<>v_table then
      v_acks := v_acks || jsonb_build_array(jsonb_build_object(
        'sync_id',v_id,'change_id',v_change,'applied',false,'reason','invalid','record',null));
      continue;
    end if;
    -- Older clients ignore the link on read. Do not let them delete its
    -- expense or modify its vehicle independently.
    if (v_input->'vehicle_links_v1') is distinct from 'true'::jsonb and (
      (v_table='expenses' and v_found and not v_row.deleted and v_row.data->>'vehicle_record_id' is not null)
      or (v_table='vehicle_records' and v_found and not v_row.deleted and exists (
        select 1 from public.ledger_records where namespace=p_namespace and ledger=p_ledger
          and table_name='expenses' and not deleted and data->>'vehicle_record_id'=v_id
      ))
    ) then
      v_acks := v_acks || jsonb_build_array(jsonb_build_object(
        'sync_id',v_id,'change_id',v_change,'applied',false,'reason','dependency',
        'record',to_jsonb(v_row)-array['namespace','ledger']));
      continue;
    end if;
    -- A legacy client cannot detach or independently modify a linked expense.
    if v_table='expenses' and v_found and not v_row.deleted and
       v_row.data->>'vehicle_record_id' is not null and not v_deleted and not (v_data ? 'vehicle_record_id') then
      if v_data = (v_row.data - 'vehicle_record_id') then
        v_data := v_row.data;
      else
        v_acks := v_acks || jsonb_build_array(jsonb_build_object(
          'sync_id',v_id,'change_id',v_change,'applied',false,'reason','dependency',
          'record',to_jsonb(v_row)-array['namespace','ledger']));
        continue;
      end if;
    end if;
    if v_table='expenses' and not v_deleted and (
      (v_found and not v_row.deleted and v_row.data->>'vehicle_record_id' is not null
       and v_data->>'vehicle_record_id' is distinct from v_row.data->>'vehicle_record_id')
      or (v_data->>'origin'='vehicle' and v_data->>'vehicle_record_id' is null)
    ) then
      v_acks := v_acks || jsonb_build_array(jsonb_build_object(
        'sync_id',v_id,'change_id',v_change,'applied',false,'reason','dependency',
        'record',case when v_found then to_jsonb(v_row)-array['namespace','ledger'] else null end));
      continue;
    end if;
    v_applied := v_found and v_row.deleted=v_deleted
      and (v_deleted or v_row.data=v_data);
    if not v_applied and coalesce(v_row.revision,0)=v_base then
      v_blocked := false;
      if not v_deleted then
        for v_ref in
          select * from (values
            ('category_items','category_id','categories'),
            ('day_places','day_id','days'),('day_places','place_id','places'),
            ('expenses','day_id','days'),('expenses','category_id','categories'),
            ('expenses','item_id','category_items'),('expenses','place_id','places'),
            ('expenses','vehicle_record_id','vehicle_records'),
            ('notes','day_id','days'),('ledger_movements','day_id','days'),
            ('recurring_expenses','category_id','categories'),('recurring_expenses','item_id','category_items')
          ) as refs(child,field,parent) where child=v_table
        loop
          if v_data->>v_ref.field is not null and not exists (
            select 1 from public.ledger_records where namespace=p_namespace and ledger=p_ledger
              and sync_id=v_data->>v_ref.field and table_name=v_ref.parent and not deleted
          ) then v_blocked := true; end if;
        end loop;
        if v_table='expenses' and v_data->>'vehicle_record_id' is not null and exists (
          select 1 from public.ledger_records where namespace=p_namespace and ledger=p_ledger
            and table_name='expenses' and not deleted and sync_id<>v_id
            and data->>'vehicle_record_id'=v_data->>'vehicle_record_id'
        ) then v_blocked := true; end if;
      else
        for v_ref in
          select * from (values
            ('category_items','category_id','categories'),
            ('day_places','day_id','days'),('day_places','place_id','places'),
            ('expenses','day_id','days'),('expenses','category_id','categories'),
            ('expenses','item_id','category_items'),('expenses','place_id','places'),
            ('expenses','vehicle_record_id','vehicle_records'),
            ('notes','day_id','days'),('ledger_movements','day_id','days'),
            ('recurring_expenses','category_id','categories'),('recurring_expenses','item_id','category_items')
          ) as refs(child,field,parent) where parent=v_table
        loop
          if exists(select 1 from public.ledger_records where namespace=p_namespace and ledger=p_ledger
            and table_name=v_ref.child and not deleted and data->>v_ref.field=v_id)
          then v_blocked := true; end if;
        end loop;
      end if;
      if not v_blocked then
        insert into public.ledger_records(namespace,ledger,sync_id,table_name,change_id,deleted,data)
          values(p_namespace,p_ledger,v_id,v_table,v_change,v_deleted,case when v_deleted then null else v_data end)
        on conflict(namespace,ledger,sync_id) do update set
          change_id=excluded.change_id,deleted=excluded.deleted,data=excluded.data,
          revision=excluded.revision
        returning * into v_row;
        v_found := true;
        v_applied := true;
      else
        v_reason := 'dependency';
      end if;
    end if;
    if not v_applied and v_reason is null then v_reason := 'stale'; end if;
    v_ack := jsonb_build_object('sync_id',v_id,'change_id',v_change,'applied',coalesce(v_applied,false),
      'reason',v_reason,'record',case when v_found then to_jsonb(v_row)-array['namespace','ledger'] else null end);
    if v_applied then
      insert into public.ledger_record_receipts values(p_namespace,p_ledger,v_change,v_id,v_ack)
        on conflict do nothing;
    end if;
    v_acks := v_acks || jsonb_build_array(v_ack);
  end loop;
  if p_cursor=-1 then return jsonb_build_object('acks',v_acks,'changes','[]'::jsonb,'cursor',0); end if;
  select coalesce(jsonb_agg(to_jsonb(item)-array['namespace','ledger'] order by item.revision),'[]'),
    coalesce(max(item.revision),p_cursor) into v_feed,v_cursor
  from (select * from public.ledger_records where namespace=p_namespace and ledger=p_ledger
    and revision>p_cursor order by revision limit 200) item;
  return jsonb_build_object('acks',v_acks,'changes',v_feed,'cursor',v_cursor);
end;
$$;
revoke all on function public.sync_ledger_records_worker(uuid,text,bigint,jsonb) from public,anon,authenticated;
revoke all on function public.sync_ledger_records_worker(uuid,text,bigint,jsonb) from public,anon,authenticated;


-- The worker is private. Linked vehicle and expense mutations are committed
-- together, including deletions, so a stale partner cannot leave half an edit.
create or replace function public.sync_ledger_records(p_namespace uuid,p_ledger text,p_cursor bigint,p_changes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_input jsonb;
  v_member jsonb;
  v_pair text;
  v_seen text[] := array[]::text[];
  v_group jsonb;
  v_result jsonb;
  v_acks jsonb := '[]'::jsonb;
  v_ack jsonb;
  v_current public.ledger_records%rowtype;
  v_linked boolean;
  v_vehicle jsonb;
  v_expense jsonb;
  v_day jsonb;
  v_registered public.ledger_vehicle_expense_pairs%rowtype;
  v_feed jsonb := '[]'::jsonb;
  v_extra jsonb := '[]'::jsonb;
  v_partner public.ledger_records%rowtype;
  v_partner_id text;
begin
  -- The worker verifies membership before any ledger records are inspected.
  perform public.sync_ledger_records_worker(p_namespace,p_ledger,-1,'[]'::jsonb);
  if p_cursor is null or p_cursor<0 or jsonb_typeof(p_changes) is distinct from 'array'
     or jsonb_array_length(p_changes)>100 then
    raise invalid_parameter_value using message='Invalid ledger batch';
  end if;
  for v_input in select value from jsonb_array_elements(p_changes) loop
    v_pair := v_input->>'vehicle_pair_id';
    if v_pair is not null then
      if v_pair=any(v_seen) then continue; end if;
      v_seen := array_append(v_seen,v_pair);
      select coalesce(jsonb_agg(value order by
        case when (value->>'deleted')='true' then
          case value->>'table_name' when 'expenses' then 0 else 1 end
        else case value->>'table_name' when 'vehicle_records' then 0 else 1 end end
      ),'[]'::jsonb) into v_group from jsonb_array_elements(p_changes)
        where value->>'vehicle_pair_id'=v_pair;
      select value into v_vehicle from jsonb_array_elements(v_group) where value->>'table_name'='vehicle_records';
      select value into v_expense from jsonb_array_elements(v_group) where value->>'table_name'='expenses';
      if jsonb_array_length(v_group)<>2 or v_vehicle is null or v_expense is null
         or v_vehicle->>'sync_id' is distinct from v_pair
         or v_vehicle->'deleted' is distinct from v_expense->'deleted'
         or v_vehicle->'vehicle_links_v1' is distinct from 'true'::jsonb
         or v_expense->'vehicle_links_v1' is distinct from 'true'::jsonb
         or ((v_vehicle->>'deleted')='false' and
           (v_expense->'data'->>'vehicle_record_id' is distinct from v_pair
            or v_expense->'data'->>'origin' is distinct from 'vehicle'
            or v_expense->'data'->'amount' is distinct from v_vehicle->'data'->'amount'
            or v_expense->'data'->>'payment_type' is distinct from v_vehicle->'data'->>'payment_type')) then
        raise invalid_parameter_value using message='Invalid vehicle pair';
      end if;
      select * into v_registered from public.ledger_vehicle_expense_pairs
        where namespace=p_namespace and ledger=p_ledger and vehicle_id=v_pair;
      if found then
        if v_registered.expense_id is distinct from v_expense->>'sync_id' then
          raise invalid_parameter_value using message='Vehicle pair identity cannot change';
        end if;
      elsif v_vehicle->>'deleted'='true' or v_pair=v_expense->>'sync_id' or exists (
        select 1 from public.ledger_vehicle_expense_pairs where namespace=p_namespace
          and ledger=p_ledger and (expense_id in (v_pair,v_expense->>'sync_id')
            or vehicle_id=v_expense->>'sync_id')
      ) then
        raise invalid_parameter_value using message='Unknown vehicle pair';
      end if;
      if v_vehicle->>'deleted'='false' then
        select data into v_day from public.ledger_records where namespace=p_namespace and ledger=p_ledger
          and sync_id=v_expense->'data'->>'day_id' and table_name='days' and not deleted;
        if v_day is not null and v_day->>'date' is distinct from v_vehicle->'data'->>'date' then
          raise invalid_parameter_value using message='Invalid vehicle day';
        end if;
      else
        -- A deletion must name the actual linked expense, or be an idempotent retry.
        if exists (select 1 from public.ledger_records where namespace=p_namespace and ledger=p_ledger
          and sync_id=v_expense->>'sync_id' and not deleted
          and (table_name<>'expenses' or data->>'vehicle_record_id' is distinct from v_pair)) then
          raise invalid_parameter_value using message='Invalid vehicle deletion';
        end if;
      end if;
      begin
        v_result := public.sync_ledger_records_worker(p_namespace,p_ledger,-1,v_group);
        if exists (select 1 from jsonb_array_elements(v_result->'acks') a
          where a->'applied' is distinct from 'true'::jsonb)
          or jsonb_array_length(v_result->'acks')<>2 then
          raise exception using errcode='PZ001',message='Vehicle pair not applied';
        end if;
        v_acks := v_acks || (v_result->'acks');
        insert into public.ledger_vehicle_expense_pairs(namespace,ledger,vehicle_id,expense_id)
          values(p_namespace,p_ledger,v_pair,v_expense->>'sync_id') on conflict do nothing;
      exception when sqlstate 'PZ001' then
        for v_member in select value from jsonb_array_elements(v_group) loop
          select * into v_current from public.ledger_records where namespace=p_namespace
            and ledger=p_ledger and sync_id=v_member->>'sync_id';
          v_ack := jsonb_build_object('sync_id',v_member->>'sync_id','change_id',v_member->>'change_id',
            'applied',false,'reason',case when found then 'stale' else 'dependency' end,
            'record',case when found then (to_jsonb(v_current)-array['namespace','ledger'])
              || jsonb_build_object('vehicle_pair_id',v_pair) else null end);
          v_acks := v_acks || jsonb_build_array(v_ack);
        end loop;
      end;
    else
      -- A linked record cannot be submitted alone, including by an older app.
      select exists(select 1 from public.ledger_vehicle_expense_pairs where namespace=p_namespace
        and ledger=p_ledger and (vehicle_id=v_input->>'sync_id' or expense_id=v_input->>'sync_id'))
        or exists(select 1 from public.ledger_records where namespace=p_namespace and ledger=p_ledger
        and not deleted and (
          (table_name='expenses' and sync_id=v_input->>'sync_id' and data->>'vehicle_record_id' is not null)
          or (table_name='expenses' and data->>'vehicle_record_id'=v_input->>'sync_id'
              and v_input->>'table_name'='vehicle_records')
        )) into v_linked;
      if v_linked or (v_input->>'table_name'='expenses' and v_input->'data'->>'vehicle_record_id' is not null) then
        select * into v_current from public.ledger_records where namespace=p_namespace and ledger=p_ledger
          and sync_id=v_input->>'sync_id';
        v_acks := v_acks || jsonb_build_array(jsonb_build_object(
          'sync_id',v_input->>'sync_id','change_id',v_input->>'change_id','applied',false,'reason','dependency',
          'record',case when found then to_jsonb(v_current)-array['namespace','ledger'] else null end));
      else
        v_result := public.sync_ledger_records_worker(p_namespace,p_ledger,-1,jsonb_build_array(v_input));
        v_acks := v_acks || (v_result->'acks');
      end if;
    end if;
  end loop;
  v_result := public.sync_ledger_records_worker(p_namespace,p_ledger,p_cursor,'[]'::jsonb);
  -- Preserve the original cursor and page size. Add the latest partner even
  -- when its revision is outside this page, at most one per page record.
  for v_member in select value from jsonb_array_elements(v_result->'changes') loop
    v_pair := null;
    select vehicle_id,case when vehicle_id=v_member->>'sync_id' then expense_id else vehicle_id end
      into v_pair,v_partner_id from public.ledger_vehicle_expense_pairs
      where namespace=p_namespace and ledger=p_ledger
        and (vehicle_id=v_member->>'sync_id' or expense_id=v_member->>'sync_id');
    if found then
      v_member := v_member || jsonb_build_object('vehicle_pair_id',v_pair);
      if not exists(select 1 from jsonb_array_elements(v_result->'changes') x where x->>'sync_id'=v_partner_id)
         and not exists(select 1 from jsonb_array_elements(v_extra) x where x->>'sync_id'=v_partner_id) then
        select * into v_partner from public.ledger_records where namespace=p_namespace and ledger=p_ledger
          and sync_id=v_partner_id;
        if found then
          v_extra := v_extra || jsonb_build_array((to_jsonb(v_partner)-array['namespace','ledger'])
            || jsonb_build_object('vehicle_pair_id',v_pair));
        end if;
      end if;
    end if;
    v_feed := v_feed || jsonb_build_array(v_member);
  end loop;
  return jsonb_build_object('acks',v_acks,'changes',v_feed || v_extra,'cursor',v_result->'cursor');
end;
$$;
revoke all on function public.sync_ledger_records(uuid,text,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.sync_ledger_records(uuid,text,bigint,jsonb) to authenticated;

commit;
