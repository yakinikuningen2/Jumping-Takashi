import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {newCourse} from '../src/course-schema';

const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
let db:PGlite,courseId:string;
const scalar=async<T>(sql:string,args:unknown[]=[])=>Object.values((await db.query<Record<string,T>>(sql,args)).rows[0])[0];
const asRole=async(role:string,user:string|null,sql:string,args:unknown[]=[])=>{await db.exec(`set role ${role}`);try{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);return await db.query(sql,args);}finally{await db.exec('reset role');}};
beforeAll(async()=>{
 db=new PGlite();await db.exec(`create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;`);
 await db.exec(readFileSync(new URL('../supabase/migrations/202612060001_community_courses.sql',import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../supabase/migrations/202612180001_dynamic_courses.sql',import.meta.url),'utf8'));
 await db.query('insert into auth.users(id) values($1),($2)',[owner,other]);await db.query('insert into public.community_profiles(user_id,username) values($1,$2),($3,$4)',[owner,'Creator',other,'Visitor']);
 courseId=await scalar<string>('select community_publish_data($1,$2,null)',[owner,newCourse()]);
},30000);
afterAll(async()=>{await db?.close();});
describe('real PostgreSQL migration, grants and RLS',()=>{
 it('accepts the canonical schema and rejects nulls, strings, endpoints and malformed data',async()=>{
  expect(await scalar('select course_json_valid($1)',[newCourse()])).toBe(true);
  const samples=[null,{}, {...newCourse(),name:null},{...newCourse(),min:'0'},{...newCourse(),schemaVersion:'1'},{...newCourse(),turns:[[1,'2'],[2,3]]},{...newCourse(),warps:{1:3,3:4}},{...newCourse(),key:'2'},{...newCourse(),springs:{'01':{kind:'add',value:3}}}];
  for(const sample of samples)expect(await scalar('select course_json_valid($1)',[sample])).toBe(false);
 });
 it('validates dynamic version 2 and stores the version alongside the course',async()=>{
  const course={...newCourse(),schemaVersion:2,name:'Dynamic SQL',dynamic:{collapsing:[2],platforms:[],hazards:[],switches:{},goal:[9],nextChoices:{},companions:[]}};
  expect(await scalar('select course_json_valid($1)',[course])).toBe(true);
  expect(await scalar('select course_json_valid($1)',[{...course,dynamic:{...course.dynamic,goal:[]}}])).toBe(false);
  const id=await scalar<string>('select community_publish_data($1,$2,null)',[owner,course]);expect(await scalar('select schema_version from course_versions where course_id=$1',[id])).toBe(2);
  await db.query('delete from course_versions where course_id=$1',[id]);await db.query('delete from courses where id=$1',[id]);
 });
 it('allows public read but no direct writes, counter changes or service RPCs',async()=>{
  expect((await asRole('anon',null,'select * from courses')).rows).toHaveLength(1);
  for(const sql of ['delete from courses','update courses set published=false','insert into course_likes select id,\''+other+'\',now() from courses','select * from course_tickets','select community_publish_data(null,\'{}\',null)','select community_consume_rate(\'a\',\'b\',10,60)'])await expect(asRole('anon',null,sql)).rejects.toThrow(/permission denied/);
  await expect(asRole('authenticated',other,'update community_profiles set is_admin=true')).rejects.toThrow(/permission denied/);
 });
 it('keeps likes unique and author management scoped',async()=>{
  await db.query('select community_set_like($1,$2,true)',[courseId,other]);await db.query('select community_set_like($1,$2,true)',[courseId,other]);
  expect(await scalar('select count(*)::int from course_likes')).toBe(1);
  await expect(db.query("select community_manage($1,$2,'unpublish')",[courseId,other])).rejects.toThrow(/FORBIDDEN/);
  await db.query("select community_manage($1,$2,'unpublish')",[courseId,owner]);
  expect((await asRole('anon',null,'select * from courses')).rows).toHaveLength(0);
  expect((await asRole('authenticated',other,'select * from course_versions')).rows).toHaveLength(0);
  expect((await asRole('authenticated',owner,'select * from course_versions')).rows).toHaveLength(1);
  await db.query("select community_manage($1,$2,'publish')",[courseId,owner]);
 });
 it('records one participant per version, reuses tickets and never duplicates course data',async()=>{
  const args=['actor','ip',null,newCourse(),courseId,1];
  const result=await scalar<{ticket:string;expiresAt:string}>('select community_start_ticket($1,$2,$3,$4,$5,$6)',args),ticket=result.ticket;
  expect(await scalar('select community_start_ticket($1,$2,$3,$4,$5,$6)',args)).toEqual(result);
  expect(await scalar('select count(*)::int from course_participants')).toBe(1);
  expect(await scalar('select course_data from course_tickets where id=$1',[ticket])).toEqual({});
  await expect(db.query('select community_finish_ticket($1,$2,true)',[ticket,'intruder'])).rejects.toThrow(/INVALID_TICKET/);
  expect(await scalar('select community_finish_ticket($1,$2,true)',[ticket,'actor'])).toBe(true);
  expect(await scalar('select community_finish_ticket($1,$2,true)',[ticket,'actor'])).toBe(true);
  const details=await scalar<{players:number;clears:number}>('select community_course_json($1,null,$2,null)',[courseId,'actor']);expect(details.players).toBe(1);expect(details.clears).toBe(1);
 });
 it('keeps old versions intact and enforces ownership and changed contents',async()=>{
  const updated={...newCourse(),name:'Version 2'};
  await expect(db.query('select community_publish_data($1,$2,$3)',[other,updated,courseId])).rejects.toThrow(/FORBIDDEN/);
  expect(await scalar('select community_publish_data($1,$2,$3)',[owner,newCourse(),courseId])).toBe(courseId);
  expect(await scalar('select community_publish_data($1,$2,null)',[owner,newCourse()])).toBe(courseId);
  expect(await scalar('select count(*)::int from courses')).toBe(1);
  expect(await scalar('select count(*)::int from course_versions')).toBe(1);
  expect(await scalar('select community_publish_data($1,$2,$3)',[owner,updated,courseId])).toBe(courseId);
  const previous=await scalar<{players:number;data:{name:string}}>('select community_course_json($1,1,$2,null)',[courseId,'actor']);expect(previous.players).toBe(1);expect(previous.data.name).toBe(newCourse().name);
  const current=await scalar<{players:number}>('select community_course_json($1,null,$2,null)',[courseId,'actor']);expect(current.players).toBe(0);
 });
 it('paginates and omits played versions from the requested actor',async()=>{
  const list=await scalar<{total:number;courses:unknown[]}>('select community_list($1,null,$2,$3,0,2,false,false)',['actor','','newest']);expect(list.total).toBe(1);expect(list.courses).toHaveLength(1);
  const empty=await scalar<{courses:unknown[]}>('select community_list($1,null,$2,$3,1,2,false,false)',['actor','','newest']);expect(empty.courses).toHaveLength(0);
 });
 it('rejects excess mutations and only an administrator can hide courses',async()=>{
  await db.query('select community_consume_rate($1,$2,1,60)',['test-rate','like']);await expect(db.query('select community_consume_rate($1,$2,1,60)',['test-rate','like'])).rejects.toThrow(/RATE_LIMIT/);
  await expect(db.query("select community_manage($1,$2,'hide')",[courseId,owner])).rejects.toThrow(/FORBIDDEN/);
  await db.query('update community_profiles set is_admin=true where user_id=$1',[other]);await db.query("select community_manage($1,$2,'hide')",[courseId,other]);
  expect(await scalar('select community_course_json($1,null,$2,null)',[courseId,'actor'])).toBeNull();
  await expect(db.query("select community_manage($1,$2,'publish')",[courseId,owner])).rejects.toThrow();
 });
});
