-- Read-only production smoke check. No rows or counters are written.
-- Run via an owner connection: the validator is deliberately service-only.
begin read only;
set local role service_role;
with sample as (
 select '{"schemaVersion":1,"name":"Validation probe","description":"","min":0,"max":16,"goal":9,"turns":[[2,4],[3,5],[1,2]],"hazards":[],"springs":{},"warps":{},"key":null}'::jsonb as legacy,
 '{"collapsing":[4],"platforms":[],"hazards":[],"switches":{},"goal":[9],"nextChoices":{"4":[7,3]},"companions":[]}'::jsonb as dynamic
)
select
 to_regprocedure('public.course_json_valid_v1(jsonb)') is not null as migration_applied,
 public.course_json_valid(legacy) as legacy_valid,
 public.course_json_valid(jsonb_set(legacy,'{schemaVersion}','2') || jsonb_build_object('dynamic',dynamic)) as dynamic_valid,
 not public.course_json_valid(jsonb_set(legacy,'{schemaVersion}','2') || jsonb_build_object('dynamic',jsonb_set(dynamic,'{goal}','[]'))) as invalid_period_rejected,
 (select bool_and(relrowsecurity) from pg_class where oid in ('public.courses'::regclass,'public.course_versions'::regclass,'public.course_likes'::regclass,'public.course_tickets'::regclass)) as rls_enabled,
 not has_table_privilege('anon','public.courses','INSERT,UPDATE,DELETE') as anon_writes_denied,
 not has_function_privilege('authenticated','public.community_publish_data(uuid,jsonb,text)','EXECUTE') as direct_publish_denied
from sample;
commit;
