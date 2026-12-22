-- Run after the vehicle link migration. All test records are rolled back.
begin;
insert into auth.users(id,email)
values ('d6fb2935-0000-4000-8000-000000000001','fuel-sync@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub','d6fb2935-0000-4000-8000-000000000001',true);

do $$
declare
  owner uuid := auth.uid();
  day_key text := 'days:323032362d31322d3139';
  category_key text := 'categories:6675656c';
  vehicle_key text := repeat('1',32);
  expense_key text := repeat('2',32);
  next_vehicle_key text := repeat('3',32);
  next_expense_key text := repeat('4',32);
  resp jsonb;
  vehicle jsonb;
  expense jsonb;
  new_vehicle jsonb;
  new_expense jsonb;
  legacy_delete jsonb;
  vehicle_revision bigint;
  expense_revision bigint;
  acknowledged integer;
  base_cursor bigint;
  page_vehicle_key text := repeat('e',32);
  page_expense_key text := repeat('f',32);
begin
  resp := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(
    jsonb_build_object('sync_id',day_key,'change_id',repeat('a',32),'base_revision',0,'table_name','days',
      'deleted',false,'data',jsonb_build_object('date','2026-12-19','deposit_today',0)),
    jsonb_build_object('sync_id',category_key,'change_id',repeat('b',32),'base_revision',0,'table_name','categories',
      'deleted',false,'data',jsonb_build_object('name','Fuel','icon','⛽','icon_type','emoji','sort_order',4,'is_active',1))
  ));
  select count(*) into acknowledged from jsonb_array_elements(resp->'acks') x where x->>'applied'='true';
  if acknowledged<>2 then raise exception 'Legacy day or category failed to sync'; end if;

  vehicle := jsonb_build_object(
    'sync_id',vehicle_key,'change_id',repeat('c',32),'base_revision',0,'table_name','vehicle_records','deleted',false,
    'vehicle_pair_id',vehicle_key,'vehicle_links_v1',true,
    'data',jsonb_build_object('date','2026-12-19','reading',100,'liters',1,'price_per_liter',105,
      'amount',105,'payment_type','online','created_at','2026-12-19 09:00:00')
  );
  expense := jsonb_build_object(
    'sync_id',expense_key,'change_id',repeat('d',32),'base_revision',0,'table_name','expenses','deleted',false,
    'vehicle_pair_id',vehicle_key,'vehicle_links_v1',true,
    'data',jsonb_build_object('day_id',day_key,'category_id',category_key,'item_id',null,'amount',105,
      'payment_type','online','place_id',null,'note','Fuel QA','created_at',null,'origin','vehicle',
      'recurrence_key',null,'vehicle_record_id',vehicle_key)
  );
  resp := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(vehicle,expense));
  select count(*) into acknowledged from jsonb_array_elements(resp->'acks') x where x->>'applied'='true';
  if acknowledged<>2 then raise exception 'Fuel pair failed to sync: %',resp->'acks'; end if;

  select (x#>>'{record,revision}')::bigint into vehicle_revision
    from jsonb_array_elements(resp->'acks') x where x->>'sync_id'=vehicle_key;
  select (x#>>'{record,revision}')::bigint into expense_revision
    from jsonb_array_elements(resp->'acks') x where x->>'sync_id'=expense_key;

  new_vehicle := vehicle || jsonb_build_object('change_id',repeat('e',32),'base_revision',vehicle_revision);
  new_vehicle := jsonb_set(jsonb_set(new_vehicle,'{data,amount}','110'),'{data,price_per_liter}','110');
  new_expense := jsonb_set(expense || jsonb_build_object('change_id',repeat('f',32)), '{data,amount}', '110');
  resp := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(new_vehicle,new_expense));
  if exists(select 1 from jsonb_array_elements(resp->'acks') x where x->>'applied'='true')
     or not exists(select 1 from jsonb_array_elements(resp->'changes') x where x->>'sync_id'=vehicle_key
       and x->>'revision'=vehicle_revision::text and x#>>'{data,amount}'='105')
     or not exists(select 1 from jsonb_array_elements(resp->'changes') x where x->>'sync_id'=expense_key
       and x->>'revision'=expense_revision::text and x#>>'{data,amount}'='105') then
    raise exception 'A stale expense allowed half of the pair to commit';
  end if;

  legacy_delete := (expense - array['vehicle_pair_id','vehicle_links_v1']) ||
    jsonb_build_object('change_id',repeat('5',32),'base_revision',expense_revision,'deleted',true,'data',null);
  resp := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(
    (new_vehicle - array['vehicle_pair_id','vehicle_links_v1']) || jsonb_build_object('change_id',repeat('6',32)),
    legacy_delete
  ));
  if exists(select 1 from jsonb_array_elements(resp->'acks') x where x->>'applied'='true')
     or not exists(select 1 from jsonb_array_elements(resp->'changes') x where x->>'sync_id'=vehicle_key
       and x->>'deleted'='false' and x#>>'{data,amount}'='105')
     or not exists(select 1 from jsonb_array_elements(resp->'changes') x where x->>'sync_id'=expense_key
       and x->>'deleted'='false' and x#>>'{data,vehicle_record_id}'=vehicle_key) then
    raise exception 'An older client broke an existing fuel pair';
  end if;

  new_vehicle := new_vehicle || jsonb_build_object('change_id',repeat('7',32));
  new_expense := new_expense || jsonb_build_object('change_id',repeat('8',32),'base_revision',expense_revision);
  resp := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(new_vehicle,new_expense));
  select count(*) into acknowledged from jsonb_array_elements(resp->'acks') x where x->>'applied'='true';
  if acknowledged<>2 then raise exception 'Valid paired update did not sync'; end if;
  select (x#>>'{record,revision}')::bigint into vehicle_revision
    from jsonb_array_elements(resp->'acks') x where x->>'sync_id'=vehicle_key;
  select (x#>>'{record,revision}')::bigint into expense_revision
    from jsonb_array_elements(resp->'acks') x where x->>'sync_id'=expense_key;

  new_vehicle := vehicle || jsonb_build_object('sync_id',next_vehicle_key,'vehicle_pair_id',next_vehicle_key,'change_id',repeat('9',32));
  new_expense := expense || jsonb_build_object('sync_id',next_expense_key,'vehicle_pair_id',next_vehicle_key,'change_id',repeat('a1',16));
  new_expense := jsonb_set(new_expense,'{data,vehicle_record_id}',to_jsonb(next_vehicle_key));
  resp := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(new_vehicle,new_expense));
  select count(*) into acknowledged from jsonb_array_elements(resp->'acks') x where x->>'applied'='true';
  if acknowledged<>2 then raise exception 'A second fill-up on the same date did not sync separately'; end if;

  resp := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(
    expense || jsonb_build_object('change_id',repeat('b2',16),'base_revision',expense_revision,'deleted',true,'data',null),
    vehicle || jsonb_build_object('change_id',repeat('c3',16),'base_revision',vehicle_revision,'deleted',true,'data',null)
  ));
  select count(*) into acknowledged from jsonb_array_elements(resp->'acks') x where x->>'applied'='true';
  if acknowledged<>2
     or not exists(select 1 from jsonb_array_elements(resp->'changes') x where x->>'sync_id'=vehicle_key and x->>'deleted'='true')
     or not exists(select 1 from jsonb_array_elements(resp->'changes') x where x->>'sync_id'=expense_key and x->>'deleted'='true')
     or not exists(select 1 from jsonb_array_elements(resp->'changes') x where x->>'sync_id'=next_expense_key and x->>'deleted'='false') then
    raise exception 'Pair removal did not preserve the other same-day expense';
  end if;

  select (x#>>'{record,revision}')::bigint into vehicle_revision
    from jsonb_array_elements(resp->'acks') x where x->>'sync_id'=vehicle_key;
  resp := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(
    (vehicle - array['vehicle_pair_id','vehicle_links_v1']) ||
      jsonb_build_object('change_id',repeat('d4',16),'base_revision',vehicle_revision)
  ));
  if exists(select 1 from jsonb_array_elements(resp->'acks') x where x->>'applied'='true')
     or not exists(select 1 from jsonb_array_elements(resp->'changes') x where x->>'sync_id'=vehicle_key and x->>'deleted'='true') then
    raise exception 'An older client resurrected a deleted linked fill-up';
  end if;
  base_cursor := (resp->>'cursor')::bigint;

  for page in 0..1 loop
    perform public.sync_ledger_records(owner,'personal',base_cursor,
      (select jsonb_agg(jsonb_build_object(
        'sync_id',lpad(to_hex(i+1000),32,'0'),'change_id',lpad(to_hex(i+2000),32,'0'),
        'base_revision',0,'table_name','notes','deleted',false,'data',
        jsonb_build_object('day_id',day_key,'text','QA page note','mood','other','created_at','2026-12-19 09:00:00')
      )) from generate_series(page*100+1,least(page*100+100,199)) i));
  end loop;
  new_vehicle := vehicle || jsonb_build_object('sync_id',page_vehicle_key,'vehicle_pair_id',page_vehicle_key,'change_id',repeat('e5',16));
  new_expense := expense || jsonb_build_object('sync_id',page_expense_key,'vehicle_pair_id',page_vehicle_key,'change_id',repeat('f6',16));
  new_expense := jsonb_set(new_expense,'{data,vehicle_record_id}',to_jsonb(page_vehicle_key));
  resp := public.sync_ledger_records(owner,'personal',base_cursor,jsonb_build_array(new_vehicle,new_expense));
  if jsonb_array_length(resp->'changes') <> 201
     or not exists(select 1 from jsonb_array_elements(resp->'changes') x where x->>'sync_id'=page_vehicle_key)
     or not exists(select 1 from jsonb_array_elements(resp->'changes') x where x->>'sync_id'=page_expense_key) then
    raise exception 'A pull-page boundary split a linked vehicle expense';
  end if;
end $$;
rollback;
