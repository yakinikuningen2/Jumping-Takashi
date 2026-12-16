import {courseFingerprint,newCourse,replayCourse,validateCourse,type CourseData} from './course-schema';
import type {StorageLike} from './save';

export const DRAFT_KEY='jumping-takashi:courses:v1';
export interface ClearCertificate {fingerprint:string;choices:number[]}
export interface CourseDraft {id:string;updatedAt:string;data:CourseData;certificate?:ClearCertificate;sourceId?:string}
const id=()=>globalThis.crypto?.randomUUID?.()??`draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export class DraftStore {
  constructor(private storage:StorageLike){}
  list():CourseDraft[]{
    try{
      const raw:unknown=JSON.parse(this.storage.getItem(DRAFT_KEY)??'[]');if(!Array.isArray(raw))return [];
      return raw.slice(0,20).flatMap(value=>{
        if(!value||typeof value.id!=='string'||value.id.length>100||typeof value.updatedAt!=='string')return [];
        const parsed=validateCourse(value.data);if(!parsed.ok)return [];
        const draft:CourseDraft={id:value.id,updatedAt:value.updatedAt,data:parsed.course};
        if(typeof value.sourceId==='string'&&/^[A-F0-9]{10}$/.test(value.sourceId))draft.sourceId=value.sourceId;
        const cert=value.certificate;
        if(cert&&cert.fingerprint===courseFingerprint(draft.data)&&replayCourse(draft.data,cert.choices)?.status==='clear')draft.certificate={fingerprint:cert.fingerprint,choices:cert.choices};
        return [draft];
      }).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    }catch{return [];}
  }
  save(draft:CourseDraft):void {
    const all=this.list().filter(item=>item.id!==draft.id);if(all.length>=20)throw Error('下書きは20件まで保存できます。');
    all.unshift({...draft,updatedAt:new Date().toISOString()});try{this.storage.setItem(DRAFT_KEY,JSON.stringify(all));}catch{throw Error('下書きを保存できません。ブラウザの空き容量・保存設定を確認してください。');}
  }
  remove(draftId:string):void {this.storage.setItem(DRAFT_KEY,JSON.stringify(this.list().filter(item=>item.id!==draftId)));}
  create(data:CourseData=newCourse(),sourceId?:string):CourseDraft {return {id:id(),updatedAt:new Date().toISOString(),data:structuredClone(data),...(sourceId?{sourceId}:{})};}
  duplicate(draft:CourseDraft):CourseDraft {const copy=this.create({...draft.data,name:(draft.data.name+' のコピー').slice(0,40)});this.save(copy);return copy;}
}
export class CourseEditor {
  private history:CourseData[]=[];
  constructor(public draft:CourseDraft){}
  edit(change:(course:CourseData)=>void):void {
    const previous=structuredClone(this.draft.data),next=structuredClone(previous);change(next);
    const parsed=validateCourse(next);if(!parsed.ok)throw Error(parsed.error);
    if(courseFingerprint(previous)===courseFingerprint(parsed.course))return;
    this.history.push(previous);if(this.history.length>80)this.history.shift();this.draft.data=parsed.course;delete this.draft.certificate;
  }
  undo():void {const previous=this.history.pop();if(previous){this.draft.data=previous;delete this.draft.certificate;}}
  get canUndo():boolean {return this.history.length>0;}
  certify(choices:number[]):void {if(replayCourse(this.draft.data,choices)?.status!=='clear')throw Error('クリアを確認できません。');this.draft.certificate={fingerprint:courseFingerprint(this.draft.data),choices:[...choices]};}
  get cleared():boolean {return this.draft.certificate?.fingerprint===courseFingerprint(this.draft.data);}
}
export type GimmickTool='select'|'goal'|'hazard'|'add'|'multiply'|'warp'|'key'|'remove';
export const GIMMICK_TOOLS:readonly {id:GimmickTool;label:string;value?:boolean}[]=[{id:'select',label:'選択・移動'},{id:'goal',label:'ゴール'},{id:'hazard',label:'トゲ'},{id:'add',label:'＋のばね',value:true},{id:'multiply',label:'×のばね',value:true},{id:'warp',label:'ワープ'},{id:'key',label:'鍵'},{id:'remove',label:'削除'}];
export function removeGimmicks(course:CourseData,position:number):void {course.hazards=course.hazards.filter(p=>p!==position);delete course.springs[position];if(course.key===position)course.key=null;for(const [from,to] of Object.entries(course.warps))if(Number(from)===position||to===position)delete course.warps[Number(from)];}
export function moveGimmicks(course:CourseData,from:number,to:number):void {
  const spring=course.springs[from],hazard=course.hazards.includes(from),key=course.key===from;
  const pair=Object.entries(course.warps).find(([a,b])=>Number(a)===from||b===from);
  removeGimmicks(course,from);
  if(hazard)course.hazards=[...new Set([...course.hazards,to])];if(spring)course.springs[to]=spring;if(key)course.key=to;
  if(pair){const partner=Number(pair[0])===from?pair[1]:Number(pair[0]);course.warps[to]=partner;}
  if(course.goal===from)course.goal=to;
}
