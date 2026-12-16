import type {StorageLike} from './save';

const KEY='jumping-takashi:course-cache:v1';
interface Entry {key:string;expires:number;value:unknown}
/** Bounded public cache. Private/account responses never enter persistent storage. */
export class CourseCache {
  private entries:Entry[]=[];
  constructor(private storage:StorageLike,private now:()=>number=Date.now){
    try{const raw:unknown=JSON.parse(storage.getItem(KEY)??'[]');if(Array.isArray(raw))this.entries=raw.filter(e=>e&&typeof e.key==='string'&&e.key.length<300&&typeof e.expires==='number'&&e.expires>now()).slice(-12);}catch{/* Untrusted or unavailable storage. */}
  }
  get<T>(key:string):T|undefined {const e=this.entries.find(e=>e.key===key&&e.expires>this.now());return e?structuredClone(e.value) as T:undefined;}
  set(key:string,value:unknown,ttl=120000):void {this.entries=this.entries.filter(e=>e.key!==key&&e.expires>this.now());this.entries.push({key,value:structuredClone(value),expires:this.now()+ttl});this.entries=this.entries.slice(-12);this.persist();}
  clear():void {this.entries=[];this.persist();}
  private persist():void {try{while(JSON.stringify(this.entries).length>131072)this.entries.shift();this.storage.setItem(KEY,JSON.stringify(this.entries));}catch{/* Caching must not prevent play. */}}
}
