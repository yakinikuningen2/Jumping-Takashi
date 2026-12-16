-- All mutations go through authenticated/validated Edge Functions and atomic
-- service-only functions. The browser's publishable key cannot write counters.
-- gen_random_uuid() is built into supported PostgreSQL versions.

create table public.community_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 username text not null check(char_length(btrim(username)) between 1 and 24),
 is_admin boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.courses (
 id text primary key check(id ~ '^[A-F0-9]{10}$'),
 owner_id uuid not null references auth.users(id),
 current_version integer not null default 1 check(current_version>0),
 published boolean not null default true,
 moderated boolean not null default false,
 deleted boolean not null default false,
 likes integer not null default 0 check(likes>=0),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.course_versions (
 course_id text not null references public.courses(id),version integer not null check(version>0),
 schema_version integer not null default 1 check(schema_version=1),
 data jsonb not null check(jsonb_typeof(data)='object'),
 players integer not null default 0 check(players>=0),clears integer not null default 0 check(clears>=0 and clears<=players),
 created_at timestamptz not null default now(),primary key(course_id,version)
);
create table public.course_participants (
 course_id text not null,version integer not null,actor text not null,
 user_id uuid references auth.users(id) on delete set null,
 cleared boolean not null default false,first_play_at timestamptz not null default now(),cleared_at timestamptz,
 primary key(course_id,version,actor),foreign key(course_id,version) references public.course_versions(course_id,version)
);
create table public.course_likes (
 course_id text not null references public.courses(id),user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),primary key(course_id,user_id)
);
create table public.course_tickets (
 id uuid primary key default gen_random_uuid(),actor text not null,ip_hash text not null,
 user_id uuid references auth.users(id) on delete set null,
 course_data jsonb not null,course_id text,version integer,
 created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '30 minutes',
 finished boolean not null default false,cleared boolean not null default false,
 published_at timestamptz,published_course_id text,
 foreign key(course_id,version) references public.course_versions(course_id,version)
);
create table public.course_reports (
 id uuid primary key default gen_random_uuid(),course_id text not null references public.courses(id),
 actor text not null,user_id uuid references auth.users(id) on delete set null,
 reason text not null check(reason in ('不適切な名前・説明','不正なコース','その他')),
 detail text not null default '' check(char_length(detail)<=300),created_at timestamptz not null default now(),
 unique(course_id,actor)
);
create table public.community_rate_buckets (
 key text not null,bucket timestamptz not null,hits integer not null,primary key(key,bucket)
);
create index courses_owner_idx on public.courses(owner_id,updated_at desc);
create index courses_public_idx on public.courses(created_at desc) where published and not moderated and not deleted;
create index participants_actor_idx on public.course_participants(actor,course_id,version);
create index course_tickets_expiry_idx on public.course_tickets(expires_at);

alter table public.community_profiles enable row level security;
alter table public.courses enable row level security;
alter table public.course_versions enable row level security;
alter table public.course_participants enable row level security;
alter table public.course_likes enable row level security;
alter table public.course_tickets enable row level security;
alter table public.course_reports enable row level security;
alter table public.community_rate_buckets enable row level security;

create function public.community_is_admin() returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce((select is_admin from public.community_profiles where user_id=auth.uid()),false)
$$;
revoke all on function public.community_is_admin() from public;
grant execute on function public.community_is_admin() to anon,authenticated;
create policy profiles_read on public.community_profiles for select using(true);
create policy courses_read on public.courses for select using(not deleted and ((published and not moderated) or owner_id=auth.uid() or public.community_is_admin()));
create policy versions_read on public.course_versions for select using(exists(select 1 from public.courses c where c.id=course_id));
create policy own_participants_read on public.course_participants for select to authenticated using(user_id=auth.uid());
create policy own_likes_read on public.course_likes for select to authenticated using(user_id=auth.uid());
create policy admin_reports_read on public.course_reports for select to authenticated using(public.community_is_admin());
revoke all on public.community_profiles,public.courses,public.course_versions,public.course_participants,public.course_likes,public.course_tickets,public.course_reports,public.community_rate_buckets from anon,authenticated;
grant select(user_id,username) on public.community_profiles to anon,authenticated;
grant select on public.courses,public.course_versions to anon,authenticated;
grant select on public.course_participants,public.course_likes,public.course_reports to authenticated;
grant all on public.community_profiles,public.courses,public.course_versions,public.course_participants,public.course_likes,public.course_tickets,public.course_reports,public.community_rate_buckets to service_role;

create function public.course_json_valid(d jsonb) returns boolean language plpgsql immutable set search_path=public,pg_temp as $$
declare lo int; hi int; r jsonb; v jsonb; p text; n int; c int; count_all int; ends int[]='{}';
begin
 if jsonb_typeof(d) is distinct from 'object' or d->'schemaVersion' is distinct from '1'::jsonb then return false; end if;
 if jsonb_typeof(d->'name') is distinct from 'string' or jsonb_typeof(d->'description') is distinct from 'string' then return false;end if;
 if jsonb_typeof(d->'min') is distinct from 'number' or jsonb_typeof(d->'max') is distinct from 'number' or jsonb_typeof(d->'goal') is distinct from 'number' then return false;end if;
 if char_length(btrim(d->>'name')) not between 1 and 40 or char_length(d->>'description')>240 then return false; end if;
 if not(d->>'min' ~ '^-?[0-9]+$' and d->>'max' ~ '^[0-9]+$' and d->>'goal' ~ '^-?[0-9]+$') then return false; end if;
 lo=(d->>'min')::int;hi=(d->>'max')::int;
 if lo not between -64 and 0 or hi not between 1 and 128 or hi-lo>128 or (d->>'goal')::int not between lo and hi or (d->>'goal')::int=0 then return false;end if;
 if jsonb_typeof(d->'turns') is distinct from 'array' or jsonb_array_length(d->'turns') not between 2 and 8 then return false;end if;
 c=jsonb_array_length(d->'turns'->0);if c not between 2 and 4 then return false;end if;
 for r in select value from jsonb_array_elements(d->'turns') loop
  if jsonb_typeof(r) is distinct from 'array' or jsonb_array_length(r)<>c or (select count(distinct value) from jsonb_array_elements(r))<>c then return false;end if;
  for v in select value from jsonb_array_elements(r) loop if jsonb_typeof(v) is distinct from 'number' or not(v#>>'{}' ~ '^-?[0-9]+$') or abs((v#>>'{}')::int)>24 then return false;end if;end loop;
 end loop;
 if jsonb_typeof(d->'hazards') is distinct from 'array' or jsonb_typeof(d->'springs') is distinct from 'object' or jsonb_typeof(d->'warps') is distinct from 'object' then return false;end if;
 count_all=jsonb_array_length(d->'hazards')+(select count(*) from jsonb_object_keys(d->'springs'))+(select count(*) from jsonb_object_keys(d->'warps'))+case when d->'key'='null'::jsonb then 0 else 1 end;
 if count_all>24 then return false;end if;
 if (select count(distinct value) from jsonb_array_elements(d->'hazards'))<>jsonb_array_length(d->'hazards') then return false;end if;
 for v in select value from jsonb_array_elements(d->'hazards') loop if jsonb_typeof(v) is distinct from 'number' or not(v#>>'{}' ~ '^-?[0-9]+$') or (v#>>'{}')::int not between lo and hi then return false;end if;end loop;
 for p,v in select key,value from jsonb_each(d->'springs') loop
  if jsonb_typeof(v->'value') is distinct from 'number' or not(p ~ '^-?[0-9]+$') or p::text<>(p::int)::text or p::int not between lo and hi or not(v->>'value' ~ '^[0-9]+$') then return false;end if;
  n=(v->>'value')::int;if not coalesce(((v->>'kind'='add' and n between 1 and 9) or (v->>'kind'='multiply' and n between 2 and 4)),false) then return false;end if;
 end loop;
 for p,v in select key,value from jsonb_each(d->'warps') loop
  if jsonb_typeof(v) is distinct from 'number' or not(p ~ '^-?[0-9]+$' and v#>>'{}' ~ '^-?[0-9]+$') or p::text<>(p::int)::text then return false;end if;n=(v#>>'{}')::int;
  if p::int not between lo and hi or n not between lo and hi or p::int=n or p::int=any(ends) or n=any(ends) then return false;end if;ends=ends||array[p::int,n];
 end loop;
 if d->'key'<>'null'::jsonb and (jsonb_typeof(d->'key') is distinct from 'number' or not(d->>'key' ~ '^-?[0-9]+$') or (d->>'key')::int not between lo and hi) then return false;end if;
 return d ?& array['name','description','min','max','goal','turns','hazards','springs','warps','key','schemaVersion'];
exception when others then return false;
end $$;

create function public.community_consume_rate(p_key text,p_action text,p_limit int,p_seconds int) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare hits_now int; slot timestamptz;
begin
 slot=to_timestamp(floor(extract(epoch from now())/p_seconds)*p_seconds);
 insert into public.community_rate_buckets(key,bucket,hits) values(left(p_key||':'||p_action,250),slot,1)
 on conflict(key,bucket) do update set hits=community_rate_buckets.hits+1 returning hits into hits_now;
 if hits_now>p_limit then raise exception 'RATE_LIMIT';end if;
 if random()<0.01 then delete from public.community_rate_buckets where bucket<now()-interval '2 days';delete from public.course_tickets where expires_at<now()-interval '1 day';end if;
end $$;

create function public.community_start_ticket(p_actor text,p_ip text,p_user uuid,p_data jsonb,p_course text default null,p_version int default null) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare ticket uuid; expires timestamptz; affected int;
begin
 if p_course is null then raise exception 'INVALID_COURSE';end if;
 if not public.course_json_valid(p_data) then raise exception 'INVALID_COURSE';end if;
 if p_course is not null then
  if not exists(select 1 from public.courses where id=p_course and not deleted and ((published and not moderated) or owner_id=p_user)) then raise exception 'NOT_FOUND';end if;
  if not exists(select 1 from public.course_versions where course_id=p_course and version=p_version and data=p_data) then raise exception 'VERSION_MISMATCH';end if;
  insert into public.course_participants(course_id,version,actor,user_id) values(p_course,p_version,p_actor,p_user) on conflict do nothing;
  get diagnostics affected=row_count;
  if affected=1 then update public.course_versions set players=players+1 where course_id=p_course and version=p_version;end if;
 end if;
 select id,expires_at into ticket,expires from public.course_tickets where actor=p_actor and course_id=p_course and version=p_version and expires_at>now()+interval '1 minute' order by created_at desc limit 1;
 if ticket is not null then return jsonb_build_object('ticket',ticket,'expiresAt',expires);end if;
 -- Immutable published data is stored once in course_versions, never per play.
 insert into public.course_tickets(actor,ip_hash,user_id,course_data,course_id,version) values(p_actor,p_ip,p_user,'{}',p_course,p_version) returning id,expires_at into ticket,expires;
 return jsonb_build_object('ticket',ticket,'expiresAt',expires);
end $$;
create function public.community_finish_ticket(p_ticket uuid,p_actor text,p_cleared boolean) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare t public.course_tickets; affected int;
begin
 select * into t from public.course_tickets where id=p_ticket for update;
 if not found or t.actor<>p_actor or t.expires_at<now() then raise exception 'INVALID_TICKET';end if;
 if t.finished and (t.cleared or not p_cleared) then return t.cleared;end if;
 update public.course_tickets set finished=true,cleared=p_cleared where id=p_ticket;
 if t.course_id is not null and p_cleared then
  update public.course_participants set cleared=true,cleared_at=coalesce(cleared_at,now()) where course_id=t.course_id and version=t.version and actor=p_actor and not cleared;
  get diagnostics affected=row_count;
  if affected=1 then update public.course_versions set clears=clears+1 where course_id=t.course_id and version=t.version;end if;
 end if;
 return p_cleared;
end $$;
create function public.community_publish_data(p_user uuid,p_data jsonb,p_source text default null) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.courses; new_id text; v int;
begin
 if not public.course_json_valid(p_data) then raise exception 'INVALID_COURSE';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if p_source is null then
  select existing.id into new_id from public.courses existing join public.course_versions previous on previous.course_id=existing.id and previous.version=existing.current_version
  where existing.owner_id=p_user and existing.published and not existing.deleted and not existing.moderated and previous.data=p_data limit 1;
  if new_id is not null then return new_id;end if;
 end if;
 if (select count(*) from public.courses where owner_id=p_user)>=50 and p_source is null then raise exception 'COURSE_LIMIT';end if;
 if not exists(select 1 from public.community_profiles where user_id=p_user) then raise exception 'PROFILE_REQUIRED';end if;
 if p_source is not null then
  select * into c from public.courses where id=p_source for update;
  if not found or c.owner_id<>p_user or c.deleted then raise exception 'FORBIDDEN';end if;
  if c.moderated then raise exception 'MODERATED';end if;new_id=c.id;
  if exists(select 1 from public.course_versions where course_id=c.id and version=c.current_version and data=p_data) then return new_id;end if;
  v=c.current_version+1;
  if v>30 then raise exception 'VERSION_LIMIT';end if;
  if exists(select 1 from public.course_versions where course_id=c.id and data=p_data) then raise exception 'UNCHANGED_COURSE';end if;
 else
  loop
   new_id=upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
   begin insert into public.courses(id,owner_id) values(new_id,p_user);exit;exception when unique_violation then null;end;
  end loop;v=1;
 end if;
 insert into public.course_versions(course_id,version,data) values(new_id,v,p_data);
 update public.courses set current_version=v,published=true,updated_at=now() where id=new_id;
 return new_id;
end $$;
create function public.community_set_like(p_course text,p_user uuid,p_liked boolean) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare affected int;
begin
 if not exists(select 1 from public.courses where id=p_course and published and not moderated and not deleted) then raise exception 'NOT_FOUND';end if;
 if p_liked then insert into public.course_likes(course_id,user_id) values(p_course,p_user) on conflict do nothing;else delete from public.course_likes where course_id=p_course and user_id=p_user;end if;
 get diagnostics affected=row_count;
 if affected=1 then update public.courses set likes=likes+case when p_liked then 1 else -1 end where id=p_course;end if;
end $$;
create function public.community_manage(p_course text,p_user uuid,p_operation text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare c public.courses; admin_user boolean;
begin
 select * into c from public.courses where id=p_course for update;if not found or c.deleted then raise exception 'NOT_FOUND';end if;
 select coalesce(is_admin,false) into admin_user from public.community_profiles where user_id=p_user;
 if p_operation='hide' then if not coalesce(admin_user,false) then raise exception 'FORBIDDEN';end if;update public.courses set moderated=true,published=false,updated_at=now() where id=p_course;
 else
  if c.owner_id<>p_user then raise exception 'FORBIDDEN';end if;
  if p_operation='delete' then update public.courses set deleted=true,published=false,updated_at=now() where id=p_course;
  elsif p_operation='publish' and not c.moderated then update public.courses set published=true,updated_at=now() where id=p_course;
  elsif p_operation='unpublish' then update public.courses set published=false,updated_at=now() where id=p_course;
  else raise exception 'INVALID_OPERATION';end if;
 end if;
end $$;

create function public.community_course_json(p_id text,p_version int,p_actor text,p_user uuid) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('id',c.id,'ownerId',c.owner_id,'author',p.username,'name',v.data->>'name','description',v.data->>'description','version',v.version,'published',c.published,'moderated',c.moderated,'createdAt',v.created_at,'players',v.players,'clears',v.clears,'likes',c.likes,'liked',exists(select 1 from public.course_likes l where l.course_id=c.id and l.user_id=p_user),'data',v.data)
 from public.courses c join public.course_versions v on v.course_id=c.id and v.version=coalesce(p_version,c.current_version) join public.community_profiles p on p.user_id=c.owner_id
 where c.id=p_id and not c.deleted and ((c.published and not c.moderated) or c.owner_id=p_user)
$$;
create function public.community_list(p_actor text,p_user uuid,p_query text,p_sort text,p_page int,p_limit int,p_unplayed boolean,p_mine boolean) returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 with entries as (
 select c.id,c.created_at,c.updated_at,v.players,v.clears,c.likes
 from public.courses c join public.course_versions v on v.course_id=c.id and v.version=c.current_version
 where not c.deleted and (case when p_mine then c.owner_id=p_user else c.published and not c.moderated end)
 and (p_query='' or c.id=upper(p_query) or strpos(lower(v.data->>'name'),lower(p_query))>0)
 and (not p_unplayed or not exists(select 1 from public.course_participants a where a.course_id=c.id and a.version=c.current_version and a.actor=p_actor))
 ), paged as (
 select * from entries order by
 case when p_sort='popular' then likes end desc,
 case when p_sort='players' then players end desc,
 -- Fewer than ten players: do not rank an unreliable 0%/100% above established courses.
 case when p_sort='clearRate' then case when players>=10 then clears::numeric/players else -1 end end desc,
 created_at desc,id limit least(greatest(p_limit,1),6) offset greatest(p_page,0)*least(greatest(p_limit,1),6)
 ) select jsonb_build_object('total',(select count(*) from entries),'courses',coalesce((select jsonb_agg(public.community_course_json(id,null,p_actor,p_user)) from paged),'[]'::jsonb))
$$;

-- Public/anonymous JWTs must never call service mutation functions directly.
revoke all on function public.course_json_valid(jsonb) from public,anon,authenticated;
revoke all on function public.community_consume_rate(text,text,int,int) from public,anon,authenticated;
revoke all on function public.community_start_ticket(text,text,uuid,jsonb,text,int) from public,anon,authenticated;
revoke all on function public.community_finish_ticket(uuid,text,boolean) from public,anon,authenticated;
revoke all on function public.community_publish_data(uuid,jsonb,text) from public,anon,authenticated;
revoke all on function public.community_set_like(text,uuid,boolean) from public,anon,authenticated;
revoke all on function public.community_manage(text,uuid,text) from public,anon,authenticated;
revoke all on function public.community_course_json(text,int,text,uuid) from public,anon,authenticated;
revoke all on function public.community_list(text,uuid,text,text,int,int,boolean,boolean) from public,anon,authenticated;
grant execute on function public.course_json_valid(jsonb),public.community_consume_rate(text,text,int,int),public.community_start_ticket(text,text,uuid,jsonb,text,int),public.community_finish_ticket(uuid,text,boolean),public.community_publish_data(uuid,jsonb,text),public.community_set_like(text,uuid,boolean),public.community_manage(text,uuid,text),public.community_course_json(text,int,text,uuid),public.community_list(text,uuid,text,text,int,int,boolean,boolean) to service_role;
