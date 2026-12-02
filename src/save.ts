export interface Settings { sound:boolean; reducedMotion:boolean; quality:'standard'|'low' }
export interface SaveData { version:1; cleared:number[]; attempts:Record<number,number>; settings:Settings }
export interface StorageLike { getItem(key:string):string|null;setItem(key:string,value:string):void }
export const SAVE_KEY='jump-exact:v1';
export const freshSave=():SaveData=>({version:1,cleared:[],attempts:{},settings:{sound:true,reducedMotion:typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches,quality:'standard'}});
export function loadSave(storage:StorageLike):SaveData {
  const result=freshSave();
  try {
    const value:unknown=JSON.parse(storage.getItem(SAVE_KEY)??'null');
    if(!value||typeof value!=='object')return result;
    const d=value as Record<string,unknown>;if(d.version!==1)return result;
    if(Array.isArray(d.cleared))result.cleared=[...new Set(d.cleared.filter((id):id is number=>Number.isInteger(id)&&id>=1&&id<=50))].sort((a,b)=>a-b);
    if(d.attempts&&typeof d.attempts==='object')for(const [id,count] of Object.entries(d.attempts))if(Number.isInteger(+id)&&+id>=1&&+id<=50&&typeof count==='number'&&Number.isSafeInteger(count)&&count>=0)result.attempts[+id]=count;
    if(d.settings&&typeof d.settings==='object') {const s=d.settings as Record<string,unknown>;if(typeof s.sound==='boolean')result.settings.sound=s.sound;if(typeof s.reducedMotion==='boolean')result.settings.reducedMotion=s.reducedMotion;if(s.quality==='low'||s.quality==='standard')result.settings.quality=s.quality;}
  }catch{/* Storage may be unavailable or contain stale data. */}
  return result;
}
export function persist(storage:StorageLike,data:SaveData):boolean {try {storage.setItem(SAVE_KEY,JSON.stringify(data));return true;}catch{return false;}}
export function unlocked(_data:SaveData,id:number):boolean {return Number.isInteger(id)&&id>=1&&id<=50;}
export function recordClear(data:SaveData,id:number):void {if(!data.cleared.includes(id))data.cleared.push(id);data.cleared.sort((a,b)=>a-b);}
export function sharePageUrl(page:string):string {
  try {const url=new URL(page);if(!['http:','https:'].includes(url.protocol)||['localhost','127.0.0.1','[::1]'].includes(url.hostname))return '';return url.origin+url.pathname;}catch{return '';}
}
export function shareText(stageId:number,turns:number,attempts:number,cleared:number,url:string):string {
  return `指定された${turns}回のジャンプで、ぴったり着地！\nSTAGE ${String(stageId).padStart(2,'0')} CLEAR\n挑戦 ${attempts}回 · ${cleared}/50 ステージクリア\n#JumpingTakashi\n${url}`;
}
