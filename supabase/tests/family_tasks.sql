-- Run against a development database after the family migration.
begin;
insert into auth.users(id,email) values
 ('92f12677-9553-4d3d-9e2a-0f36cf7f0391','family-a@example.invalid'),
 ('92f12677-9553-4d3d-9e2a-0f36cf7f0392','family-b@example.invalid'),
 ('92f12677-9553-4d3d-9e2a-0f36cf7f0393','family-c@example.invalid');
set local role authenticated;
select set_config('request.jwt.claim.sub','92f12677-9553-4d3d-9e2a-0f36cf7f0391',true);
do $$
declare f jsonb; invitation text; result jsonb;
begin
 f:=public.create_family();
 invitation:=public.create_family_invite((f->>'id')::uuid);
 perform set_config('test.family',f->>'id',true);
 perform set_config('test.invite',invitation,true);
 result:=public.sync_family_tasks((f->>'id')::uuid,0,jsonb_build_array(jsonb_build_object(
 'sync_id','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','change_id','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
 'base_revision',0,'title','Buy groceries','start_date','2026-12-18','status','pending',
 'assignee_id','92f12677-9553-4d3d-9e2a-0f36cf7f0391','deleted',false)));
 if (result#>>'{acks,0,applied}')::boolean is not true then raise exception 'Task write failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','92f12677-9553-4d3d-9e2a-0f36cf7f0392',true);
do $$
declare result jsonb;
begin
 result:=public.accept_family_invite(current_setting('test.invite'));
 if result->>'id' <> current_setting('test.family') then raise exception 'Join failed'; end if;
 result:=public.sync_family_tasks((result->>'id')::uuid,0,'[]');
 if result#>>'{changes,0,title}' <> 'Buy groceries' then raise exception 'Shared task missing'; end if;
end $$;
select set_config('request.jwt.claim.sub','92f12677-9553-4d3d-9e2a-0f36cf7f0393',true);
do $$
begin
 begin
  perform public.sync_family_tasks(current_setting('test.family')::uuid,0,'[]');
  raise exception 'Unrelated user accessed family';
 exception when insufficient_privilege then null;
 end;
end $$;
rollback;
