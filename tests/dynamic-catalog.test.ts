import {describe,it,expect} from 'vitest';
import {STAGES} from '../src/stages';
import {initialState,jump,stageBounds,undo,type Stage} from '../src/game';
import {independentWinningPlans} from './independent-solver';
import audit from '../DYNAMIC-STAGE-AUDIT.json';
import {projectLayout} from '../src/layout';
const newStages=STAGES.slice(60);
function without(stage:Stage,mechanic:string):Stage {
 const s=structuredClone(stage),d=s.dynamic!;
 if(mechanic==='collapse')d.collapsing=[];
 if(['appear','disappear'].includes(mechanic))d.platforms=d.platforms.filter(c=>c.positions.length>1);
 if(mechanic==='platform')d.platforms=d.platforms.filter(c=>c.positions.length===1);
 if(mechanic==='obstacle')d.hazards=d.hazards.filter(c=>c.switchId||c.positions.length===1);
 if(mechanic==='spike')d.hazards=d.hazards.filter(c=>c.switchId||c.positions.length>1);
 if(mechanic==='switch')d.switches={};if(mechanic==='goal')d.goal=[d.goal[0]];
 if(mechanic==='choices')d.nextChoices={};if(mechanic==='companion')d.companions=[];
 if(['spring','multiply'].includes(mechanic))s.springs={};if(mechanic==='warp')s.warps={};if(mechanic==='key')s.key=null;
 return s;
}
describe('five-stage dynamic mechanic progressions',()=>{
 it('introduces nine mechanics in five-stage progressions without changing the original EX stages',()=>{
  expect(newStages.map(s=>s.id)).toEqual(Array.from({length:45},(_,i)=>61+i));
  for(let group=0;group<9;group++){
   const block=audit.stages.slice(group*5,group*5+5);expect(block).toHaveLength(5);expect(block[0].mechanics).toHaveLength(1);
   const introduced=['collapse','appear','platform','obstacle','spike','switch','goal','choices','companion'][group];
   expect(block.every(s=>s.mechanics.includes(introduced)||introduced==='appear'&&s.mechanics.includes('disappear'))).toBe(true);
   expect(block.map(s=>s.turns)).toEqual([...block.map(s=>s.turns)].sort((a,b)=>a-b));
  }
  expect(newStages.some(s=>s.key!==null)).toBe(true);expect(newStages.some(s=>Object.keys(s.springs).length)).toBe(true);expect(newStages.some(s=>Object.keys(s.warps).length)).toBe(true);
 });
 it.each(newStages.map(s=>[s.id,s] as const))('stage %i has constrained complete plans and every mechanic changes the puzzle',(_id,stage)=>{
  const plans=independentWinningPlans(stage),note=audit.stages[stage.id-61],limit=note.winningPlanLimit;
  expect(plans.length).toBeGreaterThan(0);expect(plans.length).toBeLessThanOrEqual(limit);
  expect(plans.every(p=>new Set(p).size>1)).toBe(true);
  const signature=(paths:number[][])=>paths.map(p=>p.join('')).sort().join('|');
  for(const mechanic of [...note.mechanics,...note.legacy.filter(s=>s!=='backward')])expect(signature(independentWinningPlans(without(stage,mechanic))),mechanic).not.toBe(signature(plans));
  for(const plan of plans){let state=initialState();for(const choice of plan){const before=state;state=jump(stage,state,choice);expect(undo(state)).toEqual(before);}expect(state.status).toBe('clear');}
  const [lo,hi]=stageBounds(stage);expect(hi-lo+1).toBeLessThanOrEqual(256);
  expect(projectLayout(stage,260).height).toBeLessThanOrEqual(127);
  for(const cell of stage.dynamic!.platforms){if(cell.positions.length===1)expect(new Set(cell.active).size).toBe(2);else expect(new Set(cell.positions).size).toBeGreaterThan(1);}
  for(const cell of stage.dynamic!.hazards){if(cell.positions.length>1)expect(new Set(cell.positions).size).toBeGreaterThan(1);}
 });
 it('varies movement, mechanism sequences and timing instead of only translating coordinates',()=>{
  const profiles=newStages.map(s=>{const p=independentWinningPlans(s)[0];let state=initialState();const signs:number[]=[];const contacts:string[]=[];for(const c of p){state=jump(s,state,c);const h=state.history.at(-1)!;signs.push(Math.sign(h.distance));contacts.push([Object.hasOwn(s.dynamic!.switches,h.destination)?'switch':'',s.dynamic!.collapsing.includes(h.destination)?'collapse':'',Object.hasOwn(s.dynamic!.nextChoices,h.destination)?'choices':'',h.landing!==h.destination?'warp':''].join('/'));}return JSON.stringify([audit.stages[s.id-61].mechanics,signs,contacts,s.dynamic!.platforms.map(c=>c.active),s.dynamic!.hazards.map(c=>c.active)]);});
  expect(new Set(profiles).size).toBe(45);
 });
});
