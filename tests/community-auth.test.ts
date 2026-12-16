import {afterEach,describe,expect,it,vi} from 'vitest';
import {Window} from 'happy-dom';
import {CommunityApi} from '../src/community-api';

const now=()=>Math.floor(Date.now()/1000);
const person={id:'11111111-1111-4111-8111-111111111111',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{display_name:'Google name'},created_at:'2026-01-01T00:00:00Z'};
const session=(expires:number,access='old-token',refresh='old-refresh')=>({access_token:access,refresh_token:refresh,token_type:'bearer',expires_in:3600,expires_at:expires,user:person});
const windows:Window[]=[];
function setup(expires:number){
 vi.stubEnv('VITE_SUPABASE_URL','https://test.supabase.co');vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY','sb_publishable_test');
 const window=new Window({url:'https://game.example/',settings:{disableJavaScriptFileLoading:true}});windows.push(window);
 vi.stubGlobal('window',window);vi.stubGlobal('document',window.document);vi.stubGlobal('localStorage',window.localStorage);vi.stubGlobal('navigator',window.navigator);
 window.localStorage.setItem('sb-test-auth-token',JSON.stringify(session(expires)));
 const fetch=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=String(input instanceof Request?input.url:input);
  if(url.includes('/auth/v1/token?grant_type=refresh_token'))return Response.json(session(now()+3600,'new-token','new-refresh'));
  if(url.includes('/functions/v1/course-api')){const body=JSON.parse(String(init?.body));return Response.json(body.action==='account'?{name:'管理者',isAdmin:true}:{ok:true});}
  throw Error(`Unexpected request ${url}`);
 });
 vi.stubGlobal('fetch',fetch);return {window,fetch};
}
afterEach(async()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();for(const window of windows.splice(0))await window.happyDOM.close();});
describe('persisted Supabase login with on-demand refresh',()=>{
 it('restores a valid stored session only on account use, without any refresh or timer',async()=>{
  const {window,fetch}=setup(now()+3600);const timers=vi.spyOn(globalThis,'setInterval');const api=new CommunityApi(window.localStorage);
  expect(api.user).toBeNull();expect(fetch).not.toHaveBeenCalled();await api.account();expect(api.user).toMatchObject({id:person.id,name:'管理者',isAdmin:true});
  expect(fetch.mock.calls.filter(([url])=>String(url).includes('/auth/v1/token'))).toHaveLength(0);expect(timers).not.toHaveBeenCalled();
  const call=fetch.mock.calls.find(([url])=>String(url).includes('/functions/v1/course-api'));expect(new Headers(call?.[1]?.headers).get('authorization')).toBe('Bearer old-token');
 });
 it('refreshes an expired session once when needed, persists rotation, and retains administrator state',async()=>{
  const {window,fetch}=setup(now()-30);const api=new CommunityApi(window.localStorage);expect(fetch).not.toHaveBeenCalled();
  await api.account();expect(api.user).toMatchObject({id:person.id,name:'管理者',isAdmin:true});
  expect(fetch.mock.calls.filter(([url])=>String(url).includes('/auth/v1/token'))).toHaveLength(1);
  expect(JSON.parse(window.localStorage.getItem('sb-test-auth-token')!).refresh_token).toBe('new-refresh');
  await api.request('reports');expect(fetch.mock.calls.filter(([url])=>String(url).includes('/auth/v1/token'))).toHaveLength(1);
  const restarted=new CommunityApi(window.localStorage);await restarted.account();expect(restarted.user).toMatchObject({id:person.id,isAdmin:true});
  expect(fetch.mock.calls.filter(([url])=>String(url).includes('/auth/v1/token'))).toHaveLength(1);
 });
 it('reports a temporary session error instead of proceeding as a signed-out user',async()=>{
  const {window,fetch}=setup(now()+3600);const api=new CommunityApi(window.localStorage);await api.account();fetch.mockClear();
  const client=(api as unknown as {client:{auth:{getSession:()=>Promise<unknown>}}}).client;
  vi.spyOn(client.auth,'getSession').mockResolvedValue({data:{session:null},error:{message:'network error'}});
  await expect(api.account()).rejects.toThrow('ログイン状態を確認できませんでした');
  expect(api.user).toMatchObject({id:person.id,isAdmin:true});expect(fetch).not.toHaveBeenCalled();expect(window.localStorage.getItem('sb-test-auth-token')).not.toBeNull();
 });
});
