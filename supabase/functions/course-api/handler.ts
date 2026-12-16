import {analyzeCourse,replayCourse,validateCourse,type CourseData} from '../_shared/course-schema.ts';

interface User {id:string}
export interface Database {
  rpc<T=unknown>(name:string,args:Record<string,unknown>):Promise<T>;
  ticket(id:string):Promise<{id:string;actor:string;user_id:string|null;course_data:unknown;expires_at:string;course_id:string|null}|null>;
  profile(id:string):Promise<{username:string;is_admin:boolean}|null>;
  saveProfile(id:string,name:string):Promise<void>;
  report(course:string,actor:string,user:string|null,reason:string,detail:string):Promise<void>;
  reports():Promise<unknown[]>;
}
export interface Services {db:Database;user:(token:string)=>Promise<User|null>;salt:string;origins:string[];now?:()=>number}
class HttpError extends Error {constructor(public status:number,message:string){super(message);}}
const id=(value:unknown):string=>{if(typeof value!=='string'||!/^[A-F0-9]{10}$/.test(value))throw new HttpError(400,'コースIDが正しくありません。');return value;};
const uuid=(value:unknown):string=>{if(typeof value!=='string'||!/^[a-f0-9-]{36}$/i.test(value))throw new HttpError(400,'チケットが正しくありません。');return value;};
async function digest(salt:string,value:string):Promise<string>{const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(salt),{name:'HMAC',hash:'SHA-256'},false,['sign']);return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
async function readBody(request:Request):Promise<Record<string,unknown>>{
  if(!request.headers.get('content-type')?.startsWith('application/json'))throw new HttpError(415,'JSON形式で送信してください。');
  const reader=request.body?.getReader();if(!reader)throw new HttpError(400,'データがありません。');let length=0;const chunks:Uint8Array[]=[];
  while(true){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>65536){await reader.cancel();throw new HttpError(413,'データが大きすぎます。');}chunks.push(part.value);}
  const joined=new Uint8Array(length);let offset=0;for(const chunk of chunks){joined.set(chunk,offset);offset+=chunk.length;}
  let body:unknown;try{body=JSON.parse(new TextDecoder().decode(joined));}catch{throw new HttpError(400,'JSONを読み込めません。');}
  if(!body||typeof body!=='object'||Array.isArray(body))throw new HttpError(400,'データ形式が正しくありません。');return body as Record<string,unknown>;
}
export function createCourseHandler(services:Services):(request:Request)=>Promise<Response>{
 const reads=new Map<string,{slot:number;count:number}>();
 return async request=>{
  const origin=request.headers.get('origin'),allowed=!!origin&&services.origins.includes(origin);
  const headers:Record<string,string>={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin',...(allowed?{'Access-Control-Allow-Origin':origin!}:{})};
  const response=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers});
  if(origin&&!allowed)return response({error:'この公開元からは利用できません。'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Max-Age':'600'}});
  if(request.method!=='POST')return response({error:'POSTを使用してください。'},405);
  try{
   if(services.salt.length<32)throw new HttpError(503,'公開機能の設定が完了していません。');
   const body=await readBody(request),action=body.action;
   if(typeof body.visitor!=='string'||!/^[a-f0-9-]{32,36}$/i.test(body.visitor))throw new HttpError(400,'ブラウザIDが正しくありません。');
   const bearer=request.headers.get('authorization')?.replace(/^Bearer\s+/i,'')??'',user=bearer?await services.user(bearer):null;
   // Stable browser identity for public play, even if the player logs in to like.
   const visitor=await digest(services.salt,'visitor:'+body.visitor),actor=visitor,rateActor=user?await digest(services.salt,'user:'+user.id):visitor;
   const day=new Date((services.now??Date.now)()).toISOString().slice(0,10),ip=await digest(services.salt,'ip:'+day+':'+(request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()??'unknown'));
   const publicActions=['list','get','start','finish','report'];
   if(!publicActions.includes(String(action))&&!user)throw new HttpError(401,'ログインが必要です。');
   const limits:Record<string,[number,number]>={list:[120,60],get:[120,60],start:[60,600],finish:[90,600],publish:[5,3600],like:[30,60],manage:[20,60],profile:[5,60],report:[5,3600],account:[30,60],reports:[20,60]};
   const limit=limits[String(action)];if(!limit)throw new HttpError(400,'操作が正しくありません。');
   if(action==='list'||action==='get'){
    // Public reads must not grow database rate-limit tables. This bounded limiter
    // is per Edge isolate; mutations retain the persistent database limits.
    const slot=Math.floor((services.now??Date.now)()/60000),entry=reads.get(ip),count=entry?.slot===slot?entry.count+1:1;
    if(count>240)throw new HttpError(429,'操作が多すぎます。時間をおいてお試しください。');
    if(reads.size>=4096&&!entry)reads.delete(reads.keys().next().value!);reads.set(ip,{slot,count});
   }else{
    await services.db.rpc('community_consume_rate',{p_key:rateActor,p_action:action,p_limit:limit[0],p_seconds:limit[1]});
    await services.db.rpc('community_consume_rate',{p_key:ip,p_action:action,p_limit:limit[0]*4,p_seconds:limit[1]});
   }
   const get=async(courseId:string,version?:number)=>{const value=await services.db.rpc('community_course_json',{p_id:courseId,p_version:version??null,p_actor:actor,p_user:user?.id??null});if(!value)throw new HttpError(404,'コースが見つかりません。');return value as Record<string,unknown>;};
   const profile=async()=>{if(!user)throw new HttpError(401,'ログインが必要です。');let p=await services.db.profile(user.id);if(!p){await services.db.saveProfile(user.id,'プレイヤー');p={username:'プレイヤー',is_admin:false};}return p;};
   if(action==='account'){const p=await profile();return response({name:p.username,isAdmin:p.is_admin});}
   if(action==='profile'){
    if(typeof body.name!=='string'||body.name.trim().length<1||body.name.trim().length>24||/[\u0000-\u001f]/.test(body.name))throw new HttpError(400,'ユーザー名は1〜24文字にしてください。');
    await services.db.saveProfile(user!.id,body.name.trim());return response({ok:true});
   }
   if(action==='list'){
    const q=body.query as Record<string,unknown>|undefined;
    if(!q||typeof q.search!=='string'||q.search.length>80||!['newest','popular','players','clearRate'].includes(String(q.sort))||!Number.isInteger(q.page)||(q.page as number)<0||(q.page as number)>10000||![2,6].includes(Number(q.limit??6)))throw new HttpError(400,'検索条件が正しくありません。');
    if(q.mine&&!user)throw new HttpError(401,'ログインが必要です。');
    return response(await services.db.rpc('community_list',{p_actor:actor,p_user:user?.id??null,p_query:q.search.trim(),p_sort:q.sort,p_page:q.page,p_limit:q.limit??6,p_unplayed:q.unplayed===true,p_mine:q.mine===true}));
   }
   if(action==='get'){
    if(body.version!==undefined&&(!Number.isInteger(body.version)||(body.version as number)<1))throw new HttpError(400,'バージョンが正しくありません。');
    return response(await get(id(body.id),body.version as number|undefined));
   }
   if(action==='publish'){
    const validated=validateCourse(body.course);if(!validated.ok)throw new HttpError(400,validated.error);
    const analysis=analyzeCourse(validated.course);if(!analysis.solvable)throw new HttpError(400,analysis.error);
    if(replayCourse(validated.course,body.choices)?.status!=='clear')throw new HttpError(409,'変更後のコースをテストプレイでクリアしてください。');
    await profile();const courseId=await services.db.rpc<string>('community_publish_data',{p_user:user!.id,p_data:validated.course,p_source:body.sourceId===undefined?null:id(body.sourceId)});
    return response(await get(courseId));
   }
   if(action==='start'){
    if(body.version!==undefined&&(!Number.isInteger(body.version)||(body.version as number)<1))throw new HttpError(400,'バージョンが正しくありません。');
    const courseId=id(body.id),posted=await get(courseId,body.version as number|undefined),data=posted.data,version=posted.version as number;
    const validated=validateCourse(data);if(!validated.ok)throw new HttpError(400,validated.error);
    const ticket=await services.db.rpc('community_start_ticket',{p_actor:actor,p_ip:ip,p_user:user?.id??null,p_data:validated.course,p_course:courseId,p_version:version});
    return response(ticket);
   }
   if(action==='finish'){
    const ticketId=uuid(body.ticket),ticket=await services.db.ticket(ticketId);
    if(!ticket||ticket.actor!==(ticket.course_id?actor:visitor)||Date.parse(ticket.expires_at)<(services.now??Date.now)()||(ticket.user_id&&ticket.user_id!==user?.id))throw new HttpError(403,'テストプレイの確認が失効しました。もう一度プレイしてください。');
      const validated=validateCourse(ticket.course_data);if(!validated.ok)throw new HttpError(400,validated.error);
      const end=replayCourse(validated.course,body.choices);if(!end)throw new HttpError(400,'ジャンプ履歴が正しくありません。');
      const cleared=await services.db.rpc('community_finish_ticket',{p_ticket:ticketId,p_actor:ticket.actor,p_cleared:end.status==='clear'});return response({cleared});
   }
   if(action==='like'){if(typeof body.liked!=='boolean')throw new HttpError(400,'いいねの指定が正しくありません。');await services.db.rpc('community_set_like',{p_course:id(body.id),p_user:user!.id,p_liked:body.liked});return response({ok:true});}
   if(action==='manage'){
    if(!['delete','publish','unpublish','hide'].includes(String(body.operation)))throw new HttpError(400,'操作が正しくありません。');
    await services.db.rpc('community_manage',{p_course:id(body.id),p_user:user!.id,p_operation:body.operation});return response({ok:true});
   }
   if(action==='report'){
    if(!['不適切な名前・説明','不正なコース','その他'].includes(String(body.reason))||typeof body.detail!=='string'||body.detail.length>300)throw new HttpError(400,'通報内容が正しくありません。');
    await get(id(body.id));await services.db.report(id(body.id),actor,user?.id??null,String(body.reason),body.detail);return response({ok:true});
   }
   if(action==='reports'){const p=await profile();if(!p.is_admin)throw new HttpError(403,'管理者だけが利用できます。');return response({reports:await services.db.reports()});}
   throw new HttpError(400,'操作が正しくありません。');
  }catch(error){
   if(error instanceof HttpError)return response({error:error.message},error.status);
   const message=error instanceof Error?error.message:String(error);
   if(message.includes('RATE_LIMIT'))return response({error:'操作が多すぎます。時間をおいてお試しください。'},429);
   if(/FORBIDDEN|MODERATED/.test(message))return response({error:'この操作は許可されていません。'},403);
   if(/CLEAR_REQUIRED|INVALID_TICKET/.test(message))return response({error:'変更後のコースをもう一度テストプレイでクリアしてください。'},409);
   if(/NOT_FOUND/.test(message))return response({error:'コースが見つかりません。'},404);
   if(/COURSE_LIMIT/.test(message))return response({error:'投稿は1アカウント50コースまでです。'},409);
   if(/VERSION_LIMIT/.test(message))return response({error:'1コースの更新は30バージョンまでです。'},409);
   if(/UNCHANGED_COURSE/.test(message))return response({error:'同じ内容は投稿済みです。'},409);
   return response({error:'サーバーで処理できませんでした。時間をおいて再度お試しください。'},500);
  }
 };
}
export type {CourseData};
