import {createClient} from 'npm:@supabase/supabase-js@2.120.0';
import {createCourseHandler,type Database} from './handler.ts';

const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const checked=async<T>(request:PromiseLike<{data:T;error:{message:string}|null}>):Promise<T>=>{const {data,error}=await request;if(error)throw Error(error.message);return data;};
const db:Database={
 rpc:async<T>(name:string,args:Record<string,unknown>)=>await checked(admin.rpc(name,args)) as T,
 ticket:async id=>{const ticket=await checked(admin.from('course_tickets').select('id,actor,user_id,course_data,course_id,version,expires_at').eq('id',id).maybeSingle());if(!ticket)return null;const v=await checked(admin.from('course_versions').select('data').eq('course_id',ticket.course_id).eq('version',ticket.version).single());return v?{...ticket,course_data:v.data}:null;},
 profile:async id=>await checked(admin.from('community_profiles').select('username,is_admin').eq('user_id',id).maybeSingle()),
 saveProfile:async(id,username)=>{await checked(admin.from('community_profiles').upsert({user_id:id,username},{onConflict:'user_id'}));},
 report:async(course_id,actor,user_id,reason,detail)=>{await checked(admin.from('course_reports').upsert({course_id,actor,user_id,reason,detail},{onConflict:'course_id,actor',ignoreDuplicates:true}));},
 reports:async()=>await checked(admin.from('course_reports').select('id,course_id,reason,detail,created_at').order('created_at',{ascending:false}).limit(50))??[],
};
const handler=createCourseHandler({db,salt:Deno.env.get('ACTOR_SALT')??'',origins:(Deno.env.get('ALLOWED_ORIGINS')??'https://jumping-takashi.vercel.app,http://localhost:5173,http://127.0.0.1:5173').split(',').map(value=>value.trim()),user:async token=>{const {data,error}=await admin.auth.getUser(token);return error?null:data.user?{id:data.user.id}:null;}});
Deno.serve(handler);
