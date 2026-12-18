-- Preserve existing version-1 courses and validate version-2 dynamic data.
-- Apply after 202612060001_community_courses.sql and before deploying the new function.
begin;
alter function public.course_json_valid(jsonb) rename to course_json_valid_v1;
revoke all on function public.course_json_valid_v1(jsonb) from public,anon,authenticated;
grant execute on function public.course_json_valid_v1(jsonb) to service_role;

create function public.course_json_valid(d jsonb) returns boolean language plpgsql immutable set search_path=public,pg_temp as $$
declare x jsonb; cell jsonb; val jsonb; p text; lo integer; hi integer; cnt integer; items integer;
begin
 if d->'schemaVersion'='1'::jsonb then return not(d ? 'dynamic') and public.course_json_valid_v1(d);end if;
 if d->'schemaVersion' is distinct from '2'::jsonb or not public.course_json_valid_v1(jsonb_set(d-'dynamic','{schemaVersion}','1'::jsonb)) then return false;end if;
 lo=(d->>'min')::int;hi=(d->>'max')::int;cnt=jsonb_array_length(d->'turns'->0);x=d->'dynamic';
 if jsonb_typeof(x) is distinct from 'object' or jsonb_typeof(x->'collapsing') is distinct from 'array' or jsonb_typeof(x->'platforms') is distinct from 'array' or jsonb_typeof(x->'hazards') is distinct from 'array' or jsonb_typeof(x->'switches') is distinct from 'object' or jsonb_typeof(x->'nextChoices') is distinct from 'object' or jsonb_typeof(x->'goal') is distinct from 'array' or jsonb_typeof(x->'companions') is distinct from 'array' then return false;end if;
 items=jsonb_array_length(d->'hazards')+(select count(*) from jsonb_object_keys(d->'springs'))+(select count(*) from jsonb_object_keys(d->'warps'))+case when d->'key'='null' then 0 else 1 end+jsonb_array_length(x->'collapsing')+jsonb_array_length(x->'platforms')+jsonb_array_length(x->'hazards')+(select count(*) from jsonb_object_keys(x->'switches'))+(select count(*) from jsonb_object_keys(x->'nextChoices'))+jsonb_array_length(x->'companions');
 if items>24 or jsonb_array_length(x->'goal') not between 1 and 8 or x->'goal'->0<>d->'goal' or jsonb_array_length(x->'companions')>2 then return false;end if;
 if (select count(distinct value) from jsonb_array_elements(x->'collapsing'))<>jsonb_array_length(x->'collapsing') then return false;end if;
 for val in select value from jsonb_array_elements((x->'collapsing')||(x->'goal')) loop
  if jsonb_typeof(val) is distinct from 'number' or not(val#>>'{}' ~ '^-?[0-9]+$') or (val#>>'{}')::int not between lo and hi then return false;end if;
 end loop;
 for cell in select value from jsonb_array_elements((x->'platforms')||(x->'hazards')) loop
  if jsonb_typeof(cell->'positions') is distinct from 'array' or jsonb_array_length(cell->'positions') not between 1 and 8 or jsonb_typeof(cell->'active') is distinct from 'array' or jsonb_array_length(cell->'active') not between 1 and 8 then return false;end if;
  if cell ? 'switchId' and (jsonb_typeof(cell->'switchId') is distinct from 'string' or not(cell->>'switchId' ~ '^[A-Za-z0-9_-]{1,16}$')) then return false;end if;
  for val in select value from jsonb_array_elements(cell->'positions') loop if jsonb_typeof(val) is distinct from 'number' or not(val#>>'{}' ~ '^-?[0-9]+$') or (val#>>'{}')::int not between lo and hi then return false;end if;end loop;
  for val in select value from jsonb_array_elements(cell->'active') loop if jsonb_typeof(val) is distinct from 'boolean' then return false;end if;end loop;
 end loop;
 for p,val in select key,value from jsonb_each(x->'switches') loop
  if not(p ~ '^-?[0-9]+$') or p<>(p::int)::text or p::int not between lo and hi or jsonb_typeof(val) is distinct from 'string' or not(val#>>'{}' ~ '^[A-Za-z0-9_-]{1,16}$') then return false;end if;
 end loop;
 for p,cell in select key,value from jsonb_each(x->'nextChoices') loop
  if not(p ~ '^-?[0-9]+$') or p<>(p::int)::text or p::int not between lo and hi or jsonb_typeof(cell) is distinct from 'array' or jsonb_array_length(cell)<>cnt or (select count(distinct value) from jsonb_array_elements(cell))<>cnt then return false;end if;
  for val in select value from jsonb_array_elements(cell) loop if jsonb_typeof(val) is distinct from 'number' or not(val#>>'{}' ~ '^-?[0-9]+$') or abs((val#>>'{}')::int)>24 then return false;end if;end loop;
 end loop;
 for cell in select value from jsonb_array_elements(x->'companions') loop
  for p in select unnest(array['start','goal']) loop if jsonb_typeof(cell->p) is distinct from 'number' or not(cell->>p ~ '^-?[0-9]+$') or (cell->>p)::int not between lo and hi then return false;end if;end loop;
 end loop;
 return true;
exception when others then return false;
end $$;
revoke all on function public.course_json_valid(jsonb) from public,anon,authenticated;
grant execute on function public.course_json_valid(jsonb) to service_role;
alter table public.course_versions drop constraint course_versions_schema_version_check;
alter table public.course_versions add constraint course_versions_schema_version_check check(schema_version in (1,2));
create function public.community_version_schema() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin new.schema_version=(new.data->>'schemaVersion')::integer;return new;end $$;
create trigger community_version_schema_before_insert before insert on public.course_versions for each row execute function public.community_version_schema();
commit;
