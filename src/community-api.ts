import type {SupabaseClient} from '@supabase/supabase-js';
import {CourseCache} from './course-cache';
import {validateCourse,type CourseData} from './course-schema';
import type {StorageLike} from './save';

export interface OnlineCourse {id:string;ownerId:string;author:string;name:string;description:string;version:number;published:boolean;moderated:boolean;createdAt:string;players:number;clears:number;likes:number;liked:boolean;data:CourseData}
export type CourseSort='newest'|'popular'|'players'|'clearRate';
export interface CourseQuery {search:string;sort:CourseSort;page:number;unplayed:boolean;mine?:boolean;limit?:number}
export interface CoursePage {courses:OnlineCourse[];total:number}
export interface CommunityUser {id:string;name:string;isAdmin?:boolean}
export function publicSupabaseConfig(url:unknown,key:unknown):{url:string;key:string}|null {
  if(typeof url!=='string'||typeof key!=='string'||!url||!key)return null;
  try{const parsed=new URL(url);if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password)return null;
    if(key.startsWith('sb_secret_'))return null;
    if(key.split('.').length===3){const payload=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(payload.role==='service_role')return null;}
    return {url:parsed.origin,key};
  }catch{return null;}
}
export function parseOnlineCourse(value:unknown):OnlineCourse {
  if(!value||typeof value!=='object')throw Error('コースを読み込めませんでした。');
  const row=value as Record<string,unknown>,parsed=validateCourse(row.data);
  if(!parsed.ok||typeof row.id!=='string'||!/^[A-F0-9]{10}$/.test(row.id)||typeof row.ownerId!=='string'||typeof row.author!=='string'||typeof row.version!=='number'||!Number.isInteger(row.version))throw Error('公開コースの形式が正しくありません。');
  const count=(key:string)=>typeof row[key]==='number'&&Number.isSafeInteger(row[key])&&(row[key] as number)>=0?row[key] as number:0;
  return {id:row.id,ownerId:row.ownerId,author:row.author.slice(0,24),name:parsed.course.name,description:parsed.course.description,version:row.version,published:row.published===true,moderated:row.moderated===true,createdAt:String(row.createdAt??''),players:count('players'),clears:count('clears'),likes:count('likes'),liked:row.liked===true,data:parsed.course};
}
export function courseUrl(id:string,version:number):string {const url=new URL(location.protocol==='file:'?'https://jumping-takashi.vercel.app/':location.href);url.search='';url.hash='';url.searchParams.set('course',id);url.searchParams.set('version',String(version));return url.href;}
export function courseShareText(course:Pick<OnlineCourse,'id'|'version'|'name'>,cleared=false):string {return `${cleared?'投稿コースをクリアしました！':'自分でジャンプパズルのコースを作りました！ぜひ挑戦してみてください。'}\nコース名：${course.name}\nコースID：${course.id}\n${courseUrl(course.id,course.version)}\n#JumpingTakashi`;}
export class CommunityApi {
  readonly configured:boolean;
  private client:SupabaseClient|null=null;
  private initializing:Promise<SupabaseClient>|null=null;
  private cache:CourseCache;
  private inflight=new Map<string,Promise<unknown>>();
  private plays=new Map<string,{ticket:string;expires:number;cleared:boolean}>();
  private starting=new Map<string,Promise<string|null>>();
  private finishing=new Map<string,Promise<boolean>>();
  private config:{url:string;key:string}|null;
  private visitor:string;
  user:CommunityUser|null=null;
  onChange:()=>void=()=>{};
  constructor(private storage:StorageLike){
    this.cache=new CourseCache(storage);
    this.config=publicSupabaseConfig(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||import.meta.env.VITE_SUPABASE_ANON_KEY);this.configured=!!this.config;
    this.visitor=globalThis.crypto?.randomUUID?.()??Array.from({length:32},()=>Math.floor(Math.random()*16).toString(16)).join('');
    try{const stored=storage.getItem('jumping-takashi:visitor:v1');if(stored&&/^[a-f0-9-]{32,36}$/i.test(stored))this.visitor=stored;else storage.setItem('jumping-takashi:visitor:v1',this.visitor);}catch{/* Memory-only identity if storage is unavailable. */}
    try{const rows:unknown=JSON.parse(storage.getItem('jumping-takashi:plays:v1')??'[]');if(Array.isArray(rows))for(const e of rows.slice(-100))if(Array.isArray(e)&&typeof e[0]==='string'&&e[0].length<100&&e[1]&&typeof e[1].ticket==='string'&&e[1].ticket.length<=36&&typeof e[1].expires==='number'&&typeof e[1].cleared==='boolean')this.plays.set(e[0],e[1]);}catch{/* Optional local deduplication only. */}
  }
  private async auth():Promise<SupabaseClient>{
    if(!this.config)throw Error('公開コース機能は準備中です。');
    if(!this.initializing)this.initializing=(async()=>{const {createClient}=await import('@supabase/supabase-js');const c=createClient(this.config!.url,this.config!.key,{auth:{flowType:'pkce',persistSession:true,autoRefreshToken:false,detectSessionInUrl:true}});this.client=c;
      c.auth.onAuthStateChange((_event,session)=>{const previous=this.user;this.user=session?(previous?.id===session.user.id?previous:{id:session.user.id,name:String(session.user.user_metadata.display_name??'プレイヤー').slice(0,24)}):null;if(previous?.id!==this.user?.id)this.cache.clear();queueMicrotask(()=>this.onChange());});
      return c;})().catch(error=>{this.initializing=null;this.client=null;throw error;});
    return this.initializing;
  }
  private async readSession(client:SupabaseClient){
    // getSession reads persisted storage and refreshes near expiry even when
    // autoRefreshToken is false. Surface network errors instead of treating
    // them as an intentional sign-out; the SDK owns token rotation/storage.
    const {data:{session},error}=await client.auth.getSession();
    if(error)throw Error('ログイン状態を確認できませんでした。通信状況を確認し、必要に応じて再ログインしてください。');
    if(session&&this.user?.id!==session.user.id){this.user={id:session.user.id,name:String(session.user.user_metadata.display_name??'プレイヤー').slice(0,24)};this.onChange();}
    return session;
  }
  async account():Promise<void>{const client=await this.auth();const session=await this.readSession(client);if(session&&this.user){const profile=await this.request<{name:string;isAdmin:boolean}>('account');this.user={...this.user,...profile};this.onChange();}}
  async login():Promise<void>{const client=await this.auth();if(location.protocol==='file:')throw Error('ログインは公開サイトまたは開発サーバーで利用してください。');const url=new URL(location.href);url.hash='';url.searchParams.set('account','1');const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:url.href}});if(error)throw Error('Googleログインを開始できませんでした。');}
  async logout():Promise<void>{const {error}=await (await this.auth()).auth.signOut();if(error)throw Error('ログアウトできませんでした。通信状況を確認してください。');this.user=null;this.onChange();}
  async request<T>(action:string,body:Record<string,unknown>={}):Promise<T>{
    if(!this.config)throw Error('公開コース機能は準備中です。制作・下書き・テストプレイは利用できます。');
    // No client, anonymous auth, refresh timer or remote session check at game startup.
    const session=this.client?await this.readSession(this.client):null,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch(this.config.url+'/functions/v1/course-api',{method:'POST',headers:{'Content-Type':'application/json',apikey:this.config.key,...(session?{Authorization:'Bearer '+session.access_token}:{})},body:JSON.stringify({action,visitor:this.visitor,...body}),signal:controller.signal});
      const result=await response.json() as {error?:string};if(!response.ok)throw Error(result.error||'操作できませんでした。時間をおいて再度お試しください。');return result as T;
    }catch(error){if(error instanceof DOMException&&error.name==='AbortError')throw Error('通信がタイムアウトしました。');if(error instanceof TypeError)throw Error('公開コースに接続できません。時間をおいてお試しください。');throw error;}finally{clearTimeout(timer);}
  }
  private async cached<T>(key:string,load:()=>Promise<T>,parse:(value:unknown)=>T,persist=true):Promise<T>{
    if(persist){const found=this.cache.get<unknown>(key);if(found!==undefined)try{return parse(found);}catch{this.cache.clear();}}
    const existing=this.inflight.get(key);if(existing)return existing as Promise<T>;
    const task=load().then(value=>{if(persist)this.cache.set(key,value);return value;}).finally(()=>this.inflight.delete(key));this.inflight.set(key,task);return task;
  }
  async list(query:CourseQuery):Promise<CoursePage>{const parse=(v:unknown)=>{const r=v as {courses:unknown[];total:number};if(!Array.isArray(r.courses)||r.courses.length>6||!Number.isSafeInteger(r.total)||r.total<0)throw Error('一覧を読み込めません。');return {courses:r.courses.map(parseOnlineCourse),total:r.total};};return this.cached('list:'+JSON.stringify(query)+':'+(this.user?.id??''),async()=>parse(await this.request('list',{query})),parse,!this.user&&!query.mine);}
  async get(id:string,version?:number):Promise<OnlineCourse>{return this.cached(`get:${id}:${version??''}:${this.user?.id??''}`,async()=>parseOnlineCourse(await this.request('get',{id,version})),parseOnlineCourse,!this.user);}
  async start(data:OnlineCourse):Promise<string|null>{const key=`${data.id}:${data.version}`,saved=this.plays.get(key);if(saved?.cleared)return null;if(saved&&saved.expires>Date.now())return saved.ticket;const active=this.starting.get(key);if(active)return active;
    const task=this.request<{ticket:string;expiresAt:string}>('start',{id:data.id,version:data.version}).then(result=>{const expires=Date.parse(result.expiresAt);if(!/^[a-f0-9-]{36}$/i.test(result.ticket)||!Number.isFinite(expires))throw Error('記録用の確認情報が正しくありません。');this.plays.set(key,{ticket:result.ticket,expires:expires-60000,cleared:false});this.savePlays();return result.ticket;}).finally(()=>this.starting.delete(key));this.starting.set(key,task);return task;}
  private savePlays():void {this.plays=new Map([...this.plays].slice(-100));try{this.storage.setItem('jumping-takashi:plays:v1',JSON.stringify([...this.plays]));}catch{/* Retry remains safe: database uniqueness is authoritative. */}}
  async finish(ticket:string,choices:number[]):Promise<boolean>{if([...this.plays.values()].some(record=>record.ticket===ticket&&record.cleared))return true;const active=this.finishing.get(ticket);if(active)return active;const task=this.request<{cleared:boolean}>('finish',{ticket,choices}).then(result=>{if(result.cleared){for(const record of this.plays.values())if(record.ticket===ticket)record.cleared=true;this.savePlays();this.cache.clear();}return result.cleared;}).finally(()=>this.finishing.delete(ticket));this.finishing.set(ticket,task);return task;}
  async publish(course:CourseData,choices:number[],sourceId?:string):Promise<OnlineCourse>{const result=parseOnlineCourse(await this.request('publish',{course,choices,sourceId}));this.cache.clear();return result;}
  async like(id:string,liked:boolean):Promise<void>{await this.request('like',{id,liked});this.cache.clear();}
  async manage(id:string,operation:'delete'|'publish'|'unpublish'|'hide'):Promise<void>{await this.request('manage',{id,operation});this.cache.clear();}
  async profile(name:string):Promise<void>{await this.request('profile',{name});if(this.user)this.user.name=name;this.onChange();}
}
