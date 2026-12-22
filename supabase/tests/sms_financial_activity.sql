-- Use synthetic accounts and roll back all data.
begin;
insert into auth.users(id,email) values
  ('ede623a5-0000-4000-8000-000000000001','demo-sms-one@example.invalid'),
  ('ede623a5-0000-4000-8000-000000000002','demo-sms-two@example.invalid');
set local role authenticated;

do $$
declare
  activity jsonb := '{"receivedAt":1700000000000,"kind":"expense","date":"2026-12-20","amountPaise":4250,"balances":[],"account":{"kind":"account","lastDigits":"1111"}}';
  batch jsonb;
  page jsonb;
  cursor_id bigint;
begin
  perform set_config('request.jwt.claim.sub', 'ede623a5-0000-4000-8000-000000000001', true);
  select jsonb_agg(jsonb_build_object('sms_id',lpad(to_hex(i),64,'0'),'activity',activity))
    into batch from generate_series(1,200) i;
  perform public.sync_sms_financial_activity(p_rows => batch,p_read => false);
  perform public.sync_sms_financial_activity(p_rows => batch,p_read => false);
  perform public.sync_sms_financial_activity(p_rows => jsonb_build_array(jsonb_build_object('sms_id',repeat('a',64),'activity',activity)),p_read => false);
  page := public.sync_sms_financial_activity();
  if jsonb_array_length(page) <> 200 then raise exception 'Expected a full first page'; end if;
  cursor_id := (page->199->>'revision')::bigint;
  page := public.sync_sms_financial_activity(cursor_id);
  if jsonb_array_length(page) <> 1 or page->0->>'sms_id' <> repeat('a',64) then
    raise exception 'Expected exactly one remaining record after retry';
  end if;

  perform set_config('request.jwt.claim.sub', 'ede623a5-0000-4000-8000-000000000002', true);
  if public.sync_sms_financial_activity() <> '[]'::jsonb then raise exception 'Financial SMS crossed account boundaries'; end if;
  begin
    perform public.sync_sms_financial_activity(p_rows => jsonb_build_array(jsonb_build_object('sms_id',repeat('a',64),'activity',activity || '{"body":"private"}')));
    raise exception 'Original SMS text was accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.sync_sms_financial_activity(p_rows => jsonb_build_array(jsonb_build_object('sms_id',repeat('a',64),'activity',activity || '{"balances":[{"kind":"available","amountPaise":100,"body":"private"}]}')));
    raise exception 'Original text was accepted inside a balance';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform count(*) from public.sms_financial_activity;
    raise exception 'Direct table access was allowed';
  exception when insufficient_privilege then null;
  end;
end
$$;

rollback;
