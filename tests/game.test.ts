import { describe, expect, it } from 'vitest';
import { initialState, jump, solve, undo, stageBounds, type Stage } from '../src/game';
import { STAGES } from '../src/stages';

const double={kind:'multiply',value:2} as const;
const plusFive={kind:'add',value:5} as const;
const make=(overrides:Partial<Stage>={}):Stage=>({id:1,name:'test',chapter:'test',description:'',turns:[[2,4],[3,5]],goal:7,hazards:[],springs:{},warps:{},key:null,...overrides});
function winningPlans(stage:Stage){
  // Keep every complete plan, including routes that converge on one state.
  let states=[initialState()];
  for(const _turn of stage.turns)states=states.flatMap(state=>[jump(stage,state,0),jump(stage,state,1)]).filter(state=>state.status!=='failed');
  return states.filter(state=>state.status==='clear');
}
describe('exact deterministic movement',()=>{
  it('uses selected distance and records exact landing',()=>{const s=jump(make(),initialState(),1);expect(s.position).toBe(4);expect(s.history[0]).toMatchObject({choice:1,distance:4,landing:4,destination:4});});
  it('does not mutate the previous state',()=>{const s=initialState();jump(make(),s,0);expect(s).toEqual(initialState());});
  it('does not clear before the final turn',()=>{const stage=make({goal:2});expect(jump(stage,initialState(),0).status).toBe('playing');});
  it('clears only at the goal after all turns',()=>{const stage=make();const s=jump(stage,jump(stage,initialState(),0),1);expect(s.status).toBe('clear');expect(s.turn).toBe(2);});
  it.each([[7,'届かなかった'],[4,'とびこえてしまった']] as const)('gives a short failure reason for goal %i',(goal,reason)=>{const stage=make({goal});const s=jump(stage,jump(stage,initialState(),0),0);expect(s.status).toBe('failed');expect(s.reason).toBe(reason);});
  it('prevents movement after termination',()=>{const stage=make({turns:[[2,4]],goal:2});const s=jump(stage,initialState(),0);expect(jump(stage,s,1)).toBe(s);});
  it('allows overshoot followed by a backward jump',()=>{const stage=make({turns:[[8,10],[-3,-5]],goal:5});const s=jump(stage,initialState(),0);expect(s.status).toBe('playing');expect(jump(stage,s,0).status).toBe('clear');});
  it('allows negative coordinates',()=>{const stage=make({turns:[[-4,-2],[5,7]],goal:3});expect(jump(stage,jump(stage,initialState(),0),1).status).toBe('clear');});
});
describe('gimmick ordering',()=>{
  it('allows flying over hazards',()=>{expect(jump(make({hazards:[1,2,3]}),initialState(),1).status).toBe('playing');});
  it('fails on a hazardous landing',()=>{const s=jump(make({hazards:[4]}),initialState(),1);expect(s.status).toBe('failed');expect(s.reason).toBe('トゲに当たった');});
  it('does not escape a hazard using a warp',()=>{expect(jump(make({hazards:[2],warps:{2:8}}),initialState(),0).status).toBe('failed');});
  it('checks warp destination hazards',()=>{expect(jump(make({hazards:[8],warps:{2:8}}),initialState(),0).reason).toBe('トゲに当たった');});
  it('multiplies the next jump exactly once',()=>{const stage=make({turns:[[2,3],[1,4],[1,3]],springs:{2:double},goal:5});let s=jump(stage,initialState(),0);expect(s.spring).toEqual(double);s=jump(stage,s,0);expect(s.position).toBe(4);expect(s.spring).toBeNull();s=jump(stage,s,0);expect(s.status).toBe('clear');});
  it('multiplies negative jumps too',()=>{const stage=make({turns:[[2,3],[-1,-3]],springs:{2:double},goal:0});const s=jump(stage,jump(stage,initialState(),0),0);expect(s.position).toBe(0);expect(s.history[1].distance).toBe(-2);expect(s.status).toBe('clear');});
  it('re-arms a spring on another spring',()=>{const stage=make({turns:[[2,3],[1,4],[1,3]],springs:{2:double,4:double},goal:6});let s=initialState();for(let i=0;i<3;i++)s=jump(stage,s,0);expect(s.status).toBe('clear');expect(s.history.map(h=>h.distance)).toEqual([2,2,2]);});
  it('does not trigger a spring when flying over',()=>{expect(jump(make({springs:{1:double}}),initialState(),0).spring).toBeNull();});
  it('adds five to the next jump, once only',()=>{const stage=make({turns:[[2,3],[1,4],[1,3]],springs:{2:plusFive},goal:9});let s=jump(stage,initialState(),0);expect(s.spring).toEqual(plusFive);s=jump(stage,s,0);expect(s.position).toBe(8);expect(s.spring).toBeNull();s=jump(stage,s,0);expect(s.history.map(h=>h.distance)).toEqual([2,6,1]);expect(s.status).toBe('clear');});
  it('adds five algebraically to a negative distance',()=>{const stage=make({turns:[[2,3],[-2,-4]],springs:{2:plusFive},goal:5});const s=jump(stage,jump(stage,initialState(),0),0);expect(s.history[1].distance).toBe(3);expect(s.status).toBe('clear');});
  it('switches from addition to multiplication without stacking effects',()=>{const stage=make({turns:[[2,3],[1,4],[2,3],[1,4]],springs:{2:plusFive,8:double},goal:13});let s=initialState();for(let i=0;i<4;i++)s=jump(stage,s,0);expect(s.history.map(h=>h.distance)).toEqual([2,6,4,1]);expect(s.status).toBe('clear');});
  it('warps once, without chaining',()=>{const s=jump(make({warps:{2:8,8:12}}),initialState(),0);expect(s.position).toBe(8);expect(s.history[0]).toMatchObject({landing:2,destination:8,distance:2});});
  it('checks final position after warp',()=>{expect(jump(make({turns:[[2,3]],warps:{2:8},goal:8}),initialState(),0).status).toBe('clear');});
  it('activates a spring at warp exit',()=>{expect(jump(make({warps:{2:8},springs:{8:double}}),initialState(),0).spring).toEqual(double);});
  it('does not activate a spring at warp entrance',()=>{expect(jump(make({warps:{2:8},springs:{2:double}}),initialState(),0).spring).toBeNull();});
  it('activates an additive spring at warp exit',()=>{const stage=make({warps:{2:8},springs:{8:plusFive},goal:16});expect(jump(stage,jump(stage,initialState(),0),0).status).toBe('clear');});
  it('requires a key even at the exact goal',()=>{const stage=make({key:4});const s=jump(stage,jump(stage,initialState(),0),1);expect(s.status).toBe('failed');expect(s.reason).toContain('鍵');});
  it('collects keys on landing and retains them',()=>{const stage=make({goal:7,key:2});const s=jump(stage,jump(stage,initialState(),0),1);expect(s.hasKey).toBe(true);expect(s.status).toBe('clear');});
  it('does not collect a key by passing over it',()=>{expect(jump(make({key:1}),initialState(),1).hasKey).toBe(false);});
  it.each([2,8])('collects a key at warp entrance or exit (%i)',key=>{expect(jump(make({warps:{2:8},key}),initialState(),0).hasKey).toBe(true);});
  it('can collect the key on the final goal tile',()=>{expect(jump(make({turns:[[2,3]],goal:2,key:2}),initialState(),0).status).toBe('clear');});
});
describe('complete undo and reset',()=>{
  it('undoes all state, including key, warp and spring',()=>{const stage=make({warps:{2:8},key:8,springs:{8:double}});const before=initialState();const after=jump(stage,before,0);expect(after).toMatchObject({position:8,hasKey:true,spring:double});expect(undo(after)).toEqual(before);});
  it.each([double,plusFive])('restores a consumed $kind spring',spring=>{const stage=make({springs:{2:spring}});const before=jump(stage,initialState(),0);expect(undo(jump(stage,before,0))).toEqual(before);});
  it('undoes a failed landing after consuming an additive spring',()=>{const stage=make({springs:{2:plusFive},hazards:[8]});const before=jump(stage,initialState(),0);const failed=jump(stage,before,0);expect(failed.status).toBe('failed');expect(failed.spring).toBeNull();expect(undo(failed)).toEqual(before);});
  it('undoes failure and allows another choice',()=>{const stage=make({hazards:[2]});const failed=jump(stage,initialState(),0);const restored=undo(failed);expect(restored.status).toBe('playing');expect(jump(stage,restored,1).position).toBe(4);});
  it('undoes clear and preserves earlier history',()=>{const stage=make();const one=jump(stage,initialState(),0);const clear=jump(stage,one,1);expect(undo(clear)).toEqual(one);});
  it('is a no-op at the start',()=>{const s=initialState();expect(undo(s)).toBe(s);});
  it('retry begins with no key, spring or history',()=>{expect(initialState()).toMatchObject({position:0,turn:0,hasKey:false,spring:null,status:'playing',history:[]});});
});
describe('state search and all 50 stages',()=>{
  it('detects an impossible stage',()=>{expect(solve(make({goal:99}))).toBeNull();});
  it('detects a key-impossible stage',()=>{expect(solve(make({goal:7,key:99}))).toBeNull();});
  it('does not prune useful overshoots or negatives',()=>{expect(solve(make({turns:[[9,11],[-4,-7]],goal:5}))).toEqual([0,0]);});
  it('keeps states with different key and spring effects',()=>{const stage=make({turns:[[2,4],[2,4],[1,2]],key:2,warps:{4:6},springs:{6:double},goal:10});const path=solve(stage);expect(path).not.toBeNull();});
  it('has exactly 50 numbered stages',()=>{expect(STAGES.map(s=>s.id)).toEqual(Array.from({length:50},(_,i)=>i+1));});
  it('has no duplicate stage definitions',()=>{const keys=STAGES.map(({turns,goal,hazards,springs,warps,key})=>JSON.stringify({turns,goal,hazards,springs,warps,key}));expect(new Set(keys).size).toBe(50);});
  it.each(STAGES.filter(stage=>stage.hazards.length).map(stage=>[stage.id,stage] as const))('stage %i has hazards that each block an otherwise winning plan',(_id,stage)=>{
    expect(solve(stage)).not.toBeNull();
    for(const hazard of stage.hazards){
      // Remove only this hazard; all keys, springs, warps and other hazards
      // stay active, so the route must satisfy every other clear condition.
      const without={...stage,hazards:stage.hazards.filter(position=>position!==hazard)};
      const witness=winningPlans(without).find(state=>state.history.some(step=>step.landing===hazard||step.destination===hazard));
      expect(witness,`hazard ${hazard} must prevent an actual clear`).toBeDefined();
      expect(witness!.turn).toBe(stage.turns.length);expect(witness!.position).toBe(stage.goal);
      if(stage.key!==null)expect(witness!.hasKey).toBe(true);
      let blocked=initialState();for(const step of witness!.history)blocked=jump(stage,blocked,step.choice);
      expect(blocked.status).toBe('failed');expect(blocked.reason).toBe('トゲに当たった');
      const landing=blocked.history.at(-1)!;
      expect([landing.landing,landing.destination]).toContain(hazard);
    }
  });
  it('makes the first hazardous choice in stage 11 winnable if its hazard is removed',()=>{
    const stage=STAGES[10];
    expect(winningPlans({...stage,hazards:[]}).some(state=>state.history[0].choice===1)).toBe(true);
    expect(jump(stage,initialState(),1).reason).toBe('トゲに当たった');
    expect(solve(stage)).not.toBeNull();
  });
  it('does not reset the planning challenge within stages 6–10',()=>{
    let previousTurns=0,previousWinRate=1;
    for(const stage of STAGES.slice(5,10)){
      // Enumerate every complete choice sequence, without solver deduplication:
      // distinct plans ending at the same coordinate still count separately.
      let states=[initialState()];
      for(const _turn of stage.turns)states=states.flatMap(state=>[jump(stage,state,0),jump(stage,state,1)]);
      const winning=states.filter(state=>state.status==='clear');
      const winRate=winning.length/states.length;
      expect(stage.turns.length,`stage ${stage.id} turn count`).toBeGreaterThanOrEqual(previousTurns);
      expect(winning.length,`stage ${stage.id} must remain solvable`).toBeGreaterThan(0);
      expect(winRate,`stage ${stage.id} winning-plan proportion`).toBeLessThan(previousWinRate);
      for(const choice of [0,1] as const){
        let state=initialState();for(const _turn of stage.turns)state=jump(stage,state,choice);
        expect(state.status,`stage ${stage.id} repeating one button`).not.toBe('clear');
      }
      previousTurns=stage.turns.length;previousWinRate=winRate;
    }
  });
  it('requires springs and warps in their introductory chapters',()=>{for(const stage of STAGES.filter(s=>s.id>=21&&s.id<=30))expect(solve({...stage,springs:{},warps:{}})).toBeNull();});
  it('has spring-only stages with addition, multiplication and both effects',()=>{const stages=STAGES.slice(20,25);for(const stage of stages){expect(stage.hazards).toEqual([]);expect(stage.key).toBeNull();expect(stage.warps).toEqual({});}expect(Object.values(stages[0].springs).every(effect=>effect.kind==='add')).toBe(true);expect(Object.values(stages[2].springs).every(effect=>effect.kind==='multiply')).toBe(true);expect(new Set(Object.values(stages[3].springs).map(effect=>effect.kind)).size).toBe(2);});
  it('puts functioning decoy springs on an alternative route while retaining a solution without them',()=>{for(const stage of STAGES.filter(s=>s.decoySprings?.length)){const springs={...stage.springs};for(const position of stage.decoySprings!){expect(springs[position]).toBeDefined();delete springs[position];}expect(solve({...stage,springs})).not.toBeNull();}expect(STAGES.filter(s=>s.decoySprings?.length).length).toBeGreaterThan(0);});
  it('varies backward-jump placement and warp direction across the final fifteen stages',()=>{
    const stages=STAGES.slice(35);
    const patterns=new Set(stages.map(stage=>stage.turns.map(pair=>pair.some(distance=>distance<0)?'back':'forward').join(',')));
    expect(patterns.size).toBeGreaterThanOrEqual(10);
    expect(stages.some(stage=>stage.turns[0].some(distance=>distance<0))).toBe(true);
    expect(stages.some(stage=>Object.entries(stage.warps).some(([from,to])=>to<Number(from)))).toBe(true);
    expect(stages.some(stage=>Object.entries(stage.warps).some(([from,to])=>to>Number(from)))).toBe(true);
    expect(stages.some(stage=>Object.keys(stage.springs).length===0)).toBe(true);
    expect(stages.some(stage=>new Set(Object.values(stage.springs).map(effect=>effect.kind)).size===2)).toBe(true);
  });
  it('includes early and late key collection in complete solutions',()=>{
    const keyTurns=STAGES.slice(35).filter(stage=>stage.key!==null).map(stage=>{
      let state=initialState();let collected=0;
      for(const choice of solve(stage)!){const before=state;state=jump(stage,state,choice);if(!before.hasKey&&state.hasKey)collected=state.turn;}
      expect(state.status).toBe('clear');return collected;
    });
    expect(Math.min(...keyTurns)).toBe(1);expect(Math.max(...keyTurns)).toBeGreaterThanOrEqual(5);
  });
  it('includes post-warp travel and backward landings in stage bounds',()=>{const stage=make({turns:[[2,3],[10,-20]],warps:{2:100},goal:110});expect(stageBounds(stage)).toEqual([-18,111]);});
  it.each(STAGES.map(s=>[s.id,s] as const))('stage %i has a valid complete solution',(_id,stage)=>{
    const solution=solve(stage);expect(solution).not.toBeNull();expect(solution).toHaveLength(stage.turns.length);
    let s=initialState();for(const choice of solution!)s=jump(stage,s,choice);expect(s.status).toBe('clear');expect(s.position).toBe(stage.goal);if(stage.key!==null)expect(s.hasKey).toBe(true);
    const [low,high]=stageBounds(stage);for(const h of s.history){expect(h.landing).toBeGreaterThanOrEqual(low);expect(h.destination).toBeLessThanOrEqual(high);}
  });
  it('introduces the specified rules by chapter',()=>{for(const s of STAGES){if(s.id<=5)expect(s.turns.length).toBeLessThanOrEqual(4);if(s.id>=11&&s.id<=15)expect(s.hazards.length).toBeGreaterThan(0);if(s.id>=16&&s.id<=20)expect(s.turns.flat().some(x=>x<0)).toBe(true);if(s.id>=21&&s.id<=25)expect(Object.keys(s.springs).length).toBeGreaterThan(0);if(s.id>=26&&s.id<=30)expect(Object.keys(s.warps).length).toBeGreaterThan(0);if(s.id>=31&&s.id<=35)expect(s.key).not.toBeNull();}});
});
