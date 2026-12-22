-- Run in a development Supabase database after the ledger migrations.
begin;
insert into auth.users(id,email) values
 ('a61ccca0-0000-4000-8000-000000000001','ledger-a@example.invalid'),
 ('a61ccca0-0000-4000-8000-000000000002','ledger-b@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub','a61ccca0-0000-4000-8000-000000000001',true);
do $$
declare
  owner uuid := auth.uid();
  good jsonb := jsonb_build_object('sync_id','categories:666f6f64','change_id',repeat('a',32),
    'base_revision',0,'table_name','categories','deleted',false,
    'data',jsonb_build_object('name','Food','icon','🥗','icon_type','emoji','sort_order',1,'is_active',1));
  bad jsonb;
  result jsonb;
  revision bigint;
begin
  bad := jsonb_set(good,'{change_id}',to_jsonb(repeat('b',32)));
  bad := jsonb_set(bad,'{data,icon}',to_jsonb('https://example.invalid/photo.jpg'::text));
  result := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(
    bad,
    jsonb_set(jsonb_set(good,'{change_id}',to_jsonb(repeat('c',32))),'{data,is_active}','{}'),
    jsonb_set(jsonb_set(good,'{change_id}',to_jsonb(repeat('d',32))),'{data}',(good->'data')-'name'),
    jsonb_set(good,'{base_revision}',to_jsonb('bad'::text)),
    good
  ));
  if result#>>'{acks,0,reason}' <> 'invalid'
     or result#>>'{acks,1,reason}' <> 'invalid'
     or result#>>'{acks,2,reason}' <> 'invalid'
     or result#>>'{acks,3,reason}' <> 'invalid'
     or result#>>'{acks,4,applied}' <> 'true' then
    raise exception 'Invalid changes were not isolated: %',result;
  end if;
  revision := (result#>>'{acks,4,record,revision}')::bigint;
  result := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(good));
  if (result#>>'{acks,0,record,revision}')::bigint <> revision then
    raise exception 'Retry changed revision';
  end if;
  result := public.sync_ledger_records(owner,'personal',0,jsonb_build_array(
    jsonb_build_object('sync_id',repeat('e',32),'change_id',repeat('f',32),'base_revision',0,
      'table_name','notes','deleted',false,'data',jsonb_build_object(
        'day_id','days:323032362d31322d3138','text','Test','mood','other','created_at','2026-12-18 12:00:00'))
  ));
  if result#>>'{acks,0,reason}' <> 'dependency' then raise exception 'Missing dependency not held'; end if;
  begin
    perform public.sync_ledger_records('a61ccca0-0000-4000-8000-000000000002','personal',0,'[]');
    raise exception 'Unrelated personal namespace accessible';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
