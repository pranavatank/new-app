-- Runs in a rollback-only transaction against the configured dev database.
begin;

insert into auth.users (id, email) values
  ('92f12677-9553-4d3d-9e2a-0f36cf7f0381', 'rojnishi-sync-test-a@example.invalid'),
  ('92f12677-9553-4d3d-9e2a-0f36cf7f0382', 'rojnishi-sync-test-b@example.invalid');

set local role authenticated;
select set_config('request.jwt.claim.sub', '92f12677-9553-4d3d-9e2a-0f36cf7f0381', true);

do $$
declare
  v_first jsonb;
  v_result jsonb;
  v_cursor bigint;
  v_revision bigint;
  v_change jsonb := '{
    "sync_id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "change_id":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "base_revision":0, "title":"Test task", "start_date":"2026-12-16", "status":"pending", "deleted":false
  }';
begin
  v_first := public.sync_ledger_tasks('family', 0, jsonb_build_array(v_change));
  v_cursor := (v_first ->> 'cursor')::bigint;
  if v_cursor <= 0 or (v_first #>> '{acks,0,applied}')::boolean is not true then
    raise exception 'Expected the task to be written';
  end if;

  v_result := public.sync_ledger_tasks('family', 0, '[]');
  if (v_result #>> '{changes,0,title}') is distinct from 'Test task' then
    raise exception 'Expected a second client to receive the task';
  end if;

  v_result := public.sync_ledger_tasks('family', v_cursor, jsonb_build_array(v_change));
  if (v_result #>> '{acks,0,applied}')::boolean is not true or jsonb_array_length(v_result->'changes') <> 0 then
    raise exception 'Expected a retry to be idempotent';
  end if;

  v_change := v_change || jsonb_build_object('change_id','cccccccccccccccccccccccccccccccc', 'title','Stale edit');
  v_result := public.sync_ledger_tasks('family', v_cursor, jsonb_build_array(v_change));
  if (v_result #>> '{acks,0,applied}')::boolean is not false or (v_result #>> '{acks,0,task,title}') <> 'Test task' then
    raise exception 'Expected a stale edit to return the current task';
  end if;

  v_change := v_change || jsonb_build_object('base_revision', v_cursor, 'title', 'Test task completed',
    'status', 'completed', 'completed_date', '2026-12-16');
  v_result := public.sync_ledger_tasks('family', v_cursor, jsonb_build_array(v_change));
  if (v_result #>> '{changes,0,status}') is distinct from 'completed' then
    raise exception 'Expected a task completed on the other client to appear in the feed';
  end if;
  v_cursor := (v_result ->> 'cursor')::bigint;

  v_change := v_change || jsonb_build_object('change_id','eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', 'base_revision', v_cursor, 'deleted', true);
  v_result := public.sync_ledger_tasks('family', v_cursor, jsonb_build_array(v_change));
  v_revision := (v_result ->> 'cursor')::bigint;
  if (v_result #>> '{changes,0,deleted}')::boolean is not true or v_revision <= v_cursor then
    raise exception 'Expected deletion to be visible to the other client';
  end if;

  v_change := v_change || jsonb_build_object('change_id','dddddddddddddddddddddddddddddddd', 'base_revision', v_revision, 'deleted', false);
  v_result := public.sync_ledger_tasks('family', v_revision, jsonb_build_array(v_change));
  if (v_result #>> '{acks,0,applied}')::boolean is not false then
    raise exception 'Expected a deleted task to stay deleted';
  end if;

  v_result := public.sync_ledger_tasks('personal', 0, '[]');
  if jsonb_array_length(v_result->'changes') <> 0 then raise exception 'Data crossed ledgers'; end if;

  perform set_config('request.jwt.claim.sub', '92f12677-9553-4d3d-9e2a-0f36cf7f0382', true);
  v_result := public.sync_ledger_tasks('family', 0, '[]');
  if jsonb_array_length(v_result->'changes') <> 0 or exists(select 1 from public.ledger_tasks) then
    raise exception 'Data crossed accounts';
  end if;
end $$;

rollback;
