import {initialState,jump,solve,stageBounds,type Stage,type GameState} from './game.ts';
import type {ConditionalCell,DynamicRules} from './dynamic.ts';

export const COURSE_LIMITS={name:40,description:240,min:-64,max:128,length:128,turns:8,choices:4,distance:24,gimmicks:24,drafts:20} as const;
export interface CourseData {schemaVersion:1|2;name:string;description:string;min:number;max:number;goal:number;turns:number[][];hazards:number[];springs:Record<number,{kind:'add'|'multiply';value:number}>;warps:Record<number,number>;key:number|null;dynamic?:DynamicRules}
export type Validation={ok:true;course:CourseData}|{ok:false;error:string};
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const integer=(value:unknown,min:number,max:number):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
export function validateCourse(value:unknown):Validation {
  const fail=(error:string):Validation=>({ok:false,error});
  if(!object(value)||![1,2].includes(value.schemaVersion as number))return fail('コース形式が正しくありません。');
  if(typeof value.name!=='string'||!value.name.trim()||value.name.length>40||typeof value.description!=='string'||value.description.length>240)return fail('コース名は1〜40文字、説明は240文字以内にしてください。');
  if(!integer(value.min,-64,0)||!integer(value.max,1,128)||value.max-value.min>128||!integer(value.goal,value.min,value.max)||value.goal===0)return fail('範囲は0を含む128マス以内、ゴールは範囲内の0以外にしてください。');
  const {min,max}=value;
  if(!Array.isArray(value.turns)||value.turns.length<2||value.turns.length>8)return fail('ジャンプは2〜8回にしてください。');
  const count=Array.isArray(value.turns[0])?value.turns[0].length:0;
  if(count<2||count>4||value.turns.some(row=>!Array.isArray(row)||row.length!==count||row.some(n=>!integer(n,-24,24))||new Set(row).size!==count))return fail('各回は同じ数の2〜4択、距離は−24〜24の異なる整数にしてください。');
  const coordinate=(n:unknown)=>integer(n,min,max);
  if(!Array.isArray(value.hazards)||value.hazards.length>24||value.hazards.some(n=>!coordinate(n))||new Set(value.hazards).size!==value.hazards.length)return fail('トゲの位置が正しくありません。');
  if(!object(value.springs)||!object(value.warps))return fail('仕掛けの形式が正しくありません。');
  const springs:CourseData['springs']={},warps:CourseData['warps']={},ends=new Set<number>();
  if(Object.keys(value.springs).length+Object.keys(value.warps).length+value.hazards.length+(value.key===null?0:1)>24)return fail('仕掛けは合計24個以内にしてください。');
  for(const [position,effect] of Object.entries(value.springs)){
    if(String(Number(position))!==position||!coordinate(Number(position))||!object(effect)||!['add','multiply'].includes(String(effect.kind))||!integer(effect.value,effect.kind==='multiply'?2:1,effect.kind==='multiply'?4:9))return fail('ばねは+1〜+9、×2〜×4にしてください。');
    springs[Number(position)]={kind:effect.kind as 'add'|'multiply',value:effect.value};
  }
  for(const [a,b] of Object.entries(value.warps)){
    const from=Number(a);
    if(String(from)!==a||!coordinate(from)||!coordinate(b)||from===b||ends.has(from)||ends.has(b as number))return fail('ワープは範囲内の異なる2マスを結び、端点を重複させないでください。');
    ends.add(from);ends.add(b as number);warps[from]=b as number;
  }
  if(value.key!==null&&!coordinate(value.key))return fail('鍵の位置が正しくありません。');
  let dynamic:DynamicRules|undefined;
  if(value.schemaVersion===2){
    const d=value.dynamic;if(!object(d)||!Array.isArray(d.collapsing)||!Array.isArray(d.platforms)||!Array.isArray(d.hazards)||!object(d.switches)||!object(d.nextChoices)||!Array.isArray(d.goal)||!Array.isArray(d.companions))return fail('動く仕掛けの形式が正しくありません。');
    const positions=(v:unknown):v is number[]=>Array.isArray(v)&&v.length>=1&&v.length<=8&&v.every(coordinate);
    const cells=(items:unknown[]):ConditionalCell[]|null=>{const out:ConditionalCell[]=[];for(const v of items){if(!object(v)||!positions(v.positions)||!Array.isArray(v.active)||!v.active.length||v.active.length>8||v.active.some(b=>typeof b!=='boolean')||(v.switchId!==undefined&&(typeof v.switchId!=='string'||!/^[A-Za-z0-9_-]{1,16}$/.test(v.switchId))))return null;out.push({positions:[...v.positions],active:[...v.active as boolean[]],...(typeof v.switchId==='string'?{switchId:v.switchId}:{})});}return out;};
    const platforms=cells(d.platforms),movingHazards=cells(d.hazards);
    if(!positions(d.goal)||d.goal[0]!==value.goal||d.collapsing.some(n=>!coordinate(n))||new Set(d.collapsing).size!==d.collapsing.length||!platforms||!movingHazards||d.companions.length>2)return fail('動く仕掛けの座標や周期が正しくありません。');
    const switches:Record<number,string>={},nextChoices:Record<number,number[]>={};
    for(const [p,id] of Object.entries(d.switches)){if(String(Number(p))!==p||!coordinate(Number(p))||typeof id!=='string'||!/^[A-Za-z0-9_-]{1,16}$/.test(id))return fail('スイッチの設定が正しくありません。');switches[Number(p)]=id;}
    for(const [p,row] of Object.entries(d.nextChoices)){if(String(Number(p))!==p||!coordinate(Number(p))||!Array.isArray(row)||row.length!==count||row.some(n=>!integer(n,-24,24))||new Set(row).size!==count)return fail('着地後の選択肢が正しくありません。');nextChoices[Number(p)]=[...row];}
    const companions:{start:number;goal:number}[]=[];for(const c of d.companions){if(!object(c)||!coordinate(c.start)||!coordinate(c.goal))return fail('連動キャラクターの座標が正しくありません。');companions.push({start:c.start as number,goal:c.goal as number});}
    if(value.hazards.length+Object.keys(springs).length+Object.keys(warps).length+(value.key===null?0:1)+d.collapsing.length+platforms.length+movingHazards.length+Object.keys(switches).length+Object.keys(nextChoices).length+companions.length>24)return fail('仕掛けは合計24個以内にしてください。');
    dynamic={collapsing:[...d.collapsing as number[]].sort((a,b)=>a-b),platforms,hazards:movingHazards,switches,nextChoices,goal:[...d.goal],companions};
  }else if(value.dynamic!==undefined)return fail('動く仕掛けには新しいコース形式が必要です。');
  const course:CourseData={schemaVersion:value.schemaVersion as 1|2,name:value.name.trim(),description:value.description.trim(),min,max,goal:value.goal,turns:value.turns.map(row=>[...row as number[]]),hazards:[...value.hazards as number[]].sort((a,b)=>a-b),springs,warps,key:value.key as number|null,...(dynamic?{dynamic}:{})};
  return {ok:true,course};
}
export function courseStage(course:CourseData):Stage {return {id:0,name:course.name,chapter:'',description:course.description,turns:course.turns,goal:course.goal,hazards:course.hazards,springs:course.springs,warps:course.warps,key:course.key,...(course.dynamic?{dynamic:course.dynamic}:{})};}
export function courseFingerprint(course:CourseData):string {
  return JSON.stringify({...course,hazards:[...course.hazards].sort((a,b)=>a-b),springs:Object.fromEntries(Object.entries(course.springs).sort(([a],[b])=>Number(a)-Number(b))),warps:Object.fromEntries(Object.entries(course.warps).map(([a,b])=>[Math.min(Number(a),b),Math.max(Number(a),b)]).sort(([a],[b])=>a-b))});
}
export function analyzeCourse(course:CourseData):{solvable:boolean;error:string} {
  const stage=courseStage(course),[min,max]=stageBounds(stage);
  if(max-min+1>256)return {solvable:false,error:'到達できる座標の広がりを256マス以内にしてください。'};
  return solve(stage)?{solvable:true,error:''}:{solvable:false,error:'ゴールに届く組み合わせがありません。'};
}
export function replayCourse(course:CourseData,choices:unknown):GameState|null {
  if(!Array.isArray(choices)||choices.length!==course.turns.length||choices.some((c,i)=>!integer(c,0,course.turns[i].length-1)))return null;
  const stage=courseStage(course);let state=initialState();for(const choice of choices){if(state.status!=='playing')break;state=jump(stage,state,choice as number);}return state;
}
export const newCourse=():CourseData=>({schemaVersion:1,name:'新しいコース',description:'',min:0,max:16,goal:9,turns:[[2,4],[3,5],[1,2]],hazards:[],springs:{},warps:{},key:null});
export const escapeHtml=(value:unknown):string=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
