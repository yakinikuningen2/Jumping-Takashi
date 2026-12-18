import {describe,expect,it} from 'vitest';
import {freshSave,loadSave,persist,recordClear,SAVE_KEY,unlocked,type StorageLike} from '../src/save';
function memory(value:string|null=null):StorageLike {const data=new Map<string,string>();if(value!==null)data.set(SAVE_KEY,value);return {getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v);}};}
describe('validated local persistence',()=>{
  it('uses defaults on empty storage',()=>{expect(loadSave(memory())).toEqual(freshSave());});
  it.each(['{broken','null','42','"hello"','{"version":2}'])('recovers from invalid data %s',raw=>{expect(loadSave(memory(raw))).toEqual(freshSave());});
  it('round-trips cleared stages, attempts and settings',()=>{const d=freshSave();recordClear(d,1);d.attempts[1]=3;d.settings={sound:false,reducedMotion:true,quality:'low'};const storage=memory();expect(persist(storage,d)).toBe(true);expect(loadSave(storage)).toEqual(d);});
  it('validates IDs and de-duplicates, including stages after 50',()=>{expect(loadSave(memory(JSON.stringify({version:1,cleared:[1,1,50,0,51,60,106,2.5,'2',null]}))).cleared).toEqual([1,50,51,60]);});
  it('rejects invalid attempts and settings',()=>{const result=loadSave(memory(JSON.stringify({version:1,attempts:{1:3,2:-1,3:'4',51:3,60:2,106:3},settings:{sound:'yes',quality:'ultra',reducedMotion:null}})));expect(result.attempts).toEqual({1:3,51:3,60:2});expect(result.settings).toEqual(freshSave().settings);});
  it('handles storage security and quota errors',()=>{const denied={getItem:()=>{throw Error('denied');},setItem:()=>{throw Error('quota');}};expect(loadSave(denied)).toEqual(freshSave());expect(persist(denied,freshSave())).toBe(false);});
  it('opens all 105 stages without fabricating clear records',()=>{
    const data=freshSave();
    for(const id of [0,106,-1,1.5,NaN,Infinity])expect(unlocked(data,id)).toBe(false);
    for(let next=1;next<=105;next++){
      const before=[...data.cleared];
      for(let id=1;id<=105;id++)expect(unlocked(data,id)).toBe(true);
      expect(data.cleared).toEqual(before);
      recordClear(data,next);recordClear(data,next);expect(data.cleared).toHaveLength(next);
    }
  });
  it('retains legacy records together with newly cleared dynamic courses',()=>{
    const storage=memory(JSON.stringify({version:1,cleared:[1,50,51,60],attempts:{60:7},settings:{sound:false,reducedMotion:true,quality:'low'}}));
    const data=loadSave(storage);recordClear(data,61);recordClear(data,105);data.attempts[105]=2;persist(storage,data);
    expect(loadSave(storage)).toEqual(data);expect(data.cleared).toEqual([1,50,51,60,61,105]);expect(data.attempts[60]).toBe(7);
  });
  it('preserves old nonconsecutive clears while every stage is playable',()=>{
    const data=freshSave();data.cleared=[2,40];
    expect(unlocked(data,1)).toBe(true);expect(unlocked(data,2)).toBe(true);expect(unlocked(data,40)).toBe(true);
    expect(unlocked(data,3)).toBe(true);expect(unlocked(data,41)).toBe(true);
    expect(data.cleared).toEqual([2,40]);recordClear(data,1);
    expect(unlocked(data,3)).toBe(true);expect(unlocked(data,41)).toBe(true);
  });
});
