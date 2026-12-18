import {describe,it,expect} from 'vitest';
import {dynamicInitial,dynamicStep,dynamicUndo,solveDynamic,type DynamicRules} from '../src/dynamic';
import {initialState,jump,solve,undo,type Stage} from '../src/game';
import {newCourse,validateCourse,courseStage,replayCourse} from '../src/course-schema';
const base=():DynamicRules=>({collapsing:[],platforms:[],hazards:[],switches:{},goal:[8],nextChoices:{},companions:[]});
describe('dynamic turn rules foundation',()=>{
 it('collapses after landing, rejects a return and restores history on undo',()=>{const r={...base(),collapsing:[2]},a=dynamicInitial(r),b=dynamicStep(r,a,2,3),c=dynamicStep(r,b,2,3);expect(b.collapsed).toEqual([2]);expect(dynamicStep(r,c,-2,3).reason).toBe('足場が崩れた');expect(dynamicUndo([a,b,c])).toEqual(b);});
 it('evaluates moving platforms and hazards at the arrival turn',()=>{const r={...base(),platforms:[{positions:[2,4],active:[true,true]}],hazards:[{positions:[6,7],active:[false,true]}]};expect(dynamicStep(r,dynamicInitial(r),2,2).reason).toBe('足場がない');expect(dynamicStep(r,dynamicInitial(r),7,2).reason).toBe('障害物に当たった');});
 it('toggles linked objects for subsequent turns and sets next choices',()=>{const r={...base(),switches:{2:'a'},hazards:[{positions:[4],active:[true],switchId:'a'}],nextChoices:{2:[-1,2]}};const b=dynamicStep(r,dynamicInitial(r),2,2);expect(b.switches).toEqual(['a']);expect(b.nextChoices).toEqual([-1,2]);expect(dynamicStep(r,b,2,2).reason).not.toBe('障害物に当たった');});
 it('requires every character to reach its own destination and tracks a moving goal',()=>{const r={...base(),goal:[5,6,8],companions:[{start:10,goal:18}]};const b=dynamicStep(r,dynamicInitial(r),3,2);expect(dynamicStep(r,b,5,2).status).toBe('clear');expect(dynamicStep({...r,companions:[{start:10,goal:19}]},b,5,2).status).toBe('failed');});
 it('finds a complete route using altered next choices and rejects impossible courses',()=>{const r={...base(),goal:[9],nextChoices:{2:[3,7]}};expect(solveDynamic(r,[[2,4],[1,5]])).toEqual([0,1]);expect(solveDynamic({...r,goal:[99]},[[2,4],[1,5]])).toBeNull();});
 it('rejects empty timelines before exploration',()=>{expect(solveDynamic({...base(),goal:[]},[[1,2]])).toBeNull();expect(solveDynamic({...base(),hazards:[{positions:[],active:[true]}]},[[1,2]])).toBeNull();});
});
describe('versioned dynamic course validation',()=>{
 it('preserves old courses and round-trips a new dynamic course',()=>{
  const old=newCourse();expect(validateCourse(old)).toEqual({ok:true,course:old});
  const data={...old,schemaVersion:2 as const,dynamic:{...base(),goal:[old.goal],nextChoices:{4:[3,5]}}};const parsed=validateCourse(data);expect(parsed.ok).toBe(true);if(parsed.ok){expect(courseStage(parsed.course).dynamic).toEqual(data.dynamic);expect(replayCourse(parsed.course,[1,0,1])?.status).toBe('clear');}
 });
 it('rejects malformed periods, choices and legacy payloads with hidden dynamic data',()=>{
  const old=newCourse(),dynamic={...base(),goal:[old.goal]};
  expect(validateCourse({...old,dynamic}).ok).toBe(false);
  expect(validateCourse({...old,schemaVersion:2,dynamic:{...dynamic,hazards:[{positions:[],active:[true]}]}}).ok).toBe(false);
  expect(validateCourse({...old,schemaVersion:2,dynamic:{...dynamic,nextChoices:{2:[1,1]}}}).ok).toBe(false);
  expect(validateCourse({...old,schemaVersion:2,dynamic:{...dynamic,goal:[99]}}).ok).toBe(false);
 });
});
describe('dynamic rules in the game engine',()=>{
 const stage=(dynamic:DynamicRules):Stage=>({id:0,name:'test',chapter:'',description:'',turns:[[2,4],[1,3]],goal:5,hazards:[],springs:{},warps:{},key:null,dynamic});
 it('applies landing-dependent choices to the next jump and restores the full dynamic state',()=>{
  const r={...base(),goal:[9],nextChoices:{2:[3,7]},switches:{2:'s'},collapsing:[2]};const s=stage(r),start=initialState(),first=jump(s,start,0),end=jump(s,first,1);
  expect(first.dynamic?.switches).toEqual(['s']);expect(first.dynamic?.collapsed).toEqual([2]);expect(end.position).toBe(9);expect(end.history[1].distance).toBe(7);expect(end.status).toBe('clear');expect(undo(end)).toEqual(first);expect(undo(first)).toEqual(start);expect(solve(s)).not.toBeNull();
 });
 it('checks the dynamic goal, companion goal, static warp and key in the same run',()=>{
  const r={...base(),goal:[5,5,8],companions:[{start:10,goal:15}]};const s={...stage(r),goal:5,turns:[[2,3],[2,3]],warps:{2:5},key:5};
  const first=jump(s,initialState(),0),end=jump(s,first,1);expect(first.position).toBe(5);expect(first.hasKey).toBe(true);expect(end.position).toBe(8);expect(end.status).toBe('clear');
 });
});
