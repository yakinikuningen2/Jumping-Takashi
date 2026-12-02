import {describe,expect,it} from 'vitest';
import {freshSave,loadSave,persist,recordClear,SAVE_KEY,shareText,sharePageUrl,unlocked,type StorageLike} from '../src/save';
function memory(value:string|null=null):StorageLike {const data=new Map<string,string>();if(value!==null)data.set(SAVE_KEY,value);return {getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v);}};}
describe('validated local persistence',()=>{
  it('never shares local filesystem paths or development URLs',()=>{expect(sharePageUrl('file:///C:/Users/Personal/Game.html')).toBe('');expect(sharePageUrl('http://127.0.0.1:5501/')).toBe('');expect(sharePageUrl('https://example.com/game/?private=1#result')).toBe('https://example.com/game/');});
  it('uses defaults on empty storage',()=>{expect(loadSave(memory())).toEqual(freshSave());});
  it.each(['{broken','null','42','"hello"','{"version":2}'])('recovers from invalid data %s',raw=>{expect(loadSave(memory(raw))).toEqual(freshSave());});
  it('round-trips cleared stages, attempts and settings',()=>{const d=freshSave();recordClear(d,1);d.attempts[1]=3;d.settings={sound:false,reducedMotion:true,quality:'low'};const storage=memory();expect(persist(storage,d)).toBe(true);expect(loadSave(storage)).toEqual(d);});
  it('validates IDs and de-duplicates',()=>{expect(loadSave(memory(JSON.stringify({version:1,cleared:[1,1,50,0,51,2.5,'2',null]}))).cleared).toEqual([1,50]);});
  it('rejects invalid attempts and settings',()=>{const result=loadSave(memory(JSON.stringify({version:1,attempts:{1:3,2:-1,3:'4',51:3},settings:{sound:'yes',quality:'ultra',reducedMotion:null}})));expect(result.attempts).toEqual({1:3});expect(result.settings).toEqual(freshSave().settings);});
  it('handles storage security and quota errors',()=>{const denied={getItem:()=>{throw Error('denied');},setItem:()=>{throw Error('quota');}};expect(loadSave(denied)).toEqual(freshSave());expect(persist(denied,freshSave())).toBe(false);});
  it('opens every valid stage without marking any as cleared',()=>{const d=freshSave();for(let id=1;id<=50;id++)expect(unlocked(d,id)).toBe(true);expect(d.cleared).toEqual([]);for(const id of [0,51,-1,1.5,NaN,Infinity])expect(unlocked(d,id)).toBe(false);recordClear(d,1);recordClear(d,1);expect(d.cleared).toEqual([1]);expect(unlocked(d,50)).toBe(true);});
  it('never shares distances or choice history',()=>{const text=shareText(15,5,3,15,'https://example.com/');expect(text).toContain('STAGE 15 CLEAR');expect(text).toContain('挑戦 3回');expect(text).toContain('15/50');expect(text).toContain('#JumpingTakashi');expect(text).not.toMatch(/🟦|🟧|選択|履歴|\+\d|A → B/);});
});
