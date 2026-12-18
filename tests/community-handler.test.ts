import {describe,it,expect,vi} from 'vitest';
import {createCourseHandler,type Database} from '../supabase/functions/course-api/handler';
import {newCourse} from '../src/course-schema';
const visitor='11111111-1111-4111-8111-111111111111',origin='https://jumping-takashi.vercel.app';
function setup(){
 const db:Database={rpc:vi.fn(async()=>null) as Database['rpc'],ticket:vi.fn(async()=>null),profile:vi.fn(async()=>({username:'Creator',is_admin:false})),saveProfile:vi.fn(async()=>{}),report:vi.fn(async()=>{}),reports:vi.fn(async()=>[])};
 const user=vi.fn(async(token:string)=>token==='valid'?{id:'creator'}:null),handler=createCourseHandler({db,user,salt:'x'.repeat(64),origins:[origin]});
 const send=async(body:Record<string,unknown>,login=false,from=origin)=>handler(new Request(origin,{method:'POST',headers:{'content-type':'application/json',origin:from,...(login?{authorization:'Bearer valid'}:{})},body:JSON.stringify({visitor,...body})}));
 return {db,user,handler,send};
}
describe('server authentication, validation and clear proof',()=>{
 it.each(['publish','like','manage','profile','reports'])('requires real auth for %s, ignores a claimed owner',async action=>{const {send,db,user}=setup();expect((await send({action,user:{id:'creator'},cleared:true})).status).toBe(401);expect(db.rpc).not.toHaveBeenCalled();expect(user).not.toHaveBeenCalled();});
 it('permits unauthenticated browsing without creating auth users',async()=>{const {send,db,user}=setup();vi.mocked(db.rpc).mockResolvedValue({courses:[],total:0});const response=await send({action:'list',query:{search:'',sort:'newest',page:0,limit:2}});expect(response.status).toBe(200);expect(user).not.toHaveBeenCalled();expect(db.saveProfile).not.toHaveBeenCalled();});
 it('rejects unsafe origin, large payloads and unknown operations before storage',async()=>{const {send,db}=setup();expect((await send({action:'list'},false,'https://evil.example')).status).toBe(403);expect((await send({action:'publish',text:'a'.repeat(65536)},true)).status).toBe(413);expect(db.rpc).not.toHaveBeenCalled();});
 it('never issues play tickets for local editor courses',async()=>{const {send,db}=setup();expect((await send({action:'start',course:newCourse()})).status).toBe(400);expect(vi.mocked(db.rpc).mock.calls.some(([name])=>name==='community_start_ticket')).toBe(false);});
 it('rejects forged clears and unsolvable courses without publishing',async()=>{const {send,db}=setup();expect((await send({action:'publish',course:newCourse(),choices:[0,0,0],cleared:true},true)).status).toBe(409);expect((await send({action:'publish',course:{...newCourse(),goal:16},choices:[1,1,1]},true)).status).toBe(400);expect(vi.mocked(db.rpc).mock.calls.some(([name])=>name==='community_publish_data')).toBe(false);});
 it('replays all choices against actual mechanics before the service-only publish',async()=>{const {send,db}=setup();vi.mocked(db.rpc).mockImplementation(async name=>name==='community_publish_data'?'ABCDEF1234':name==='community_course_json'?{id:'ABCDEF1234'}:null as never);expect((await send({action:'publish',course:newCourse(),choices:[1,0,1],players:1000,ownerId:'attacker'},true)).status).toBe(200);expect(db.rpc).toHaveBeenCalledWith('community_publish_data',{p_user:'creator',p_data:newCourse(),p_source:null});});
 it('validates version-2 transcripts using changed choices rather than the legacy rows',async()=>{
  const course={...newCourse(),schemaVersion:2,dynamic:{collapsing:[4],platforms:[],hazards:[],switches:{},goal:[9],nextChoices:{4:[7,3]},companions:[]}};
  const {send,db}=setup();vi.mocked(db.rpc).mockImplementation(async name=>name==='community_publish_data'?'ABCDEF1234':name==='community_course_json'?{id:'ABCDEF1234'}:null as never);
  expect((await send({action:'publish',course,choices:[1,0,1],cleared:true},true)).status).toBe(409);
  expect(vi.mocked(db.rpc).mock.calls.some(([name])=>name==='community_publish_data')).toBe(false);
  expect((await send({action:'publish',course,choices:[1,1,1]},true)).status).toBe(200);
  expect(db.rpc).toHaveBeenCalledWith('community_publish_data',{p_user:'creator',p_data:course,p_source:null});
 });
 it('rejects mismatched or expired play tickets',async()=>{const {send,db}=setup();vi.mocked(db.ticket).mockResolvedValue({id:visitor,actor:'wrong',user_id:null,course_data:newCourse(),expires_at:'2000-01-01',course_id:'ABCDEF1234'});expect((await send({action:'finish',ticket:visitor,choices:[1,0,1]})).status).toBe(403);expect(vi.mocked(db.rpc).mock.calls.some(([name])=>name==='community_finish_ticket')).toBe(false);});
 it('rejects admin operations for regular users and applies rate limits',async()=>{const {send,db}=setup();expect((await send({action:'reports'},true)).status).toBe(403);vi.mocked(db.rpc).mockRejectedValue(Error('RATE_LIMIT'));expect((await send({action:'like',id:'ABCDEF1234',liked:true},true)).status).toBe(429);});
 it('does not expose internal exceptions or secrets to callers',async()=>{const {send,db}=setup();vi.mocked(db.rpc).mockRejectedValue(Error('private_database_password'));const result=await send({action:'get',id:'ABCDEF1234'});expect(result.status).toBe(500);expect(await result.text()).not.toContain('private_database_password');});
});
