import { describe, expect, it } from 'vitest';
import { applySpring, initialState, jump, solve, undo, stageBounds, springLabel, warpDestination, type Stage } from '../src/game';
import { STAGES } from '../src/stages';

const double={kind:'multiply',value:2} as const;
const plusFive={kind:'add',value:5} as const;
const make=(overrides:Partial<Stage>={}):Stage=>({id:1,name:'test',chapter:'test',description:'',turns:[[2,4],[3,5]],goal:7,hazards:[],springs:{},warps:{},key:null,...overrides});
function winningPlans(stage:Stage){
  // Keep every complete plan, including routes that converge on one state.
  let states=[initialState()];
  for(const turn of stage.turns)states=states.flatMap(state=>turn.map((_,choice)=>jump(stage,state,choice))).filter(state=>state.status!=='failed');
  return states.filter(state=>state.status==='clear');
}
describe('exact deterministic movement',()=>{
  it('accepts third and fourth choices and explores them in the solver and bounds',()=>{
    const stage=make({turns:[[2,4,5],[1,3,6,8]],goal:13});
    expect(solve(stage)).toEqual([2,3]);
    const state=jump(stage,jump(stage,initialState(),2),3);
    expect(state.status).toBe('clear');expect(state.history.map(step=>step.choice)).toEqual([2,3]);
    expect(stageBounds(stage)).toEqual([-1,14]);
  });
  it('ignores unavailable choice indexes without corrupting coordinates or history',()=>{
    const state=initialState();for(const choice of [-1,2,8,1.5,NaN])expect(jump(make(),state,choice)).toBe(state);
  });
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
  it.each([
    [{kind:'add',value:2},'+2',5,0],
    [{kind:'add',value:3},'+3',6,1],
    [{kind:'add',value:7},'+7',10,5],
    [{kind:'multiply',value:3},'×3',9,-6],
    [{kind:'multiply',value:4},'×4',12,-8],
  ] as const)('applies %j with its duration and labels it %s',(effect,label,boosted,negative)=>{
    const lasting=effect.kind==='multiply'?effect.value:1;
    const stage=make({turns:[[2,4],[3,6],[1,4]],springs:{2:effect},goal:2+boosted+lasting});
    const before=jump(stage,initialState(),0),after=jump(stage,before,0),last=jump(stage,after,0);
    expect(after.history[1].distance).toBe(boosted);expect(after.spring).toBeNull();
    expect(last.history[2].distance).toBe(lasting);expect(last.status).toBe('clear');expect(after.multiplier).toBe(lasting);
    expect(undo(after)).toEqual(before);
    expect(applySpring(-2,effect)).toBe(negative);expect(springLabel(effect)).toBe(label);
  });
  it('allows flying over hazards',()=>{expect(jump(make({hazards:[1,2,3]}),initialState(),1).status).toBe('playing');});
  it('fails on a hazardous landing',()=>{const s=jump(make({hazards:[4]}),initialState(),1);expect(s.status).toBe('failed');expect(s.reason).toBe('トゲに当たった');});
  it('does not escape a hazard using a warp',()=>{expect(jump(make({hazards:[2],warps:{2:8}}),initialState(),0).status).toBe('failed');});
  it('checks warp destination hazards',()=>{expect(jump(make({hazards:[8],warps:{2:8}}),initialState(),0).reason).toBe('トゲに当たった');});
  it('multiplies every remaining jump after landing on a multiplier',()=>{const stage=make({turns:[[2,3],[1,4],[1,3]],springs:{2:double},goal:6});let s=jump(stage,initialState(),0);expect(s.multiplier).toBe(2);s=jump(stage,s,0);expect(s.position).toBe(4);expect(s.spring).toBeNull();s=jump(stage,s,0);expect(s.status).toBe('clear');expect(s.history.map(step=>step.distance)).toEqual([2,2,2]);});
  it('multiplies negative jumps too',()=>{const stage=make({turns:[[2,3],[-1,-3]],springs:{2:double},goal:0});const s=jump(stage,jump(stage,initialState(),0),0);expect(s.position).toBe(0);expect(s.history[1].distance).toBe(-2);expect(s.status).toBe('clear');});
  it('compounds multipliers from consecutive springs',()=>{const stage=make({turns:[[2,3],[1,4],[1,3]],springs:{2:double,4:{kind:'multiply',value:3}},goal:10});let s=initialState();for(let i=0;i<3;i++)s=jump(stage,s,0);expect(s.status).toBe('clear');expect(s.multiplier).toBe(6);expect(s.history.map(h=>h.distance)).toEqual([2,2,6]);});
  it('does not trigger a spring when flying over',()=>{expect(jump(make({springs:{1:double}}),initialState(),0)).toMatchObject({spring:null,multiplier:1});});
  it('adds five to the next jump, once only',()=>{const stage=make({turns:[[2,3],[1,4],[1,3]],springs:{2:plusFive},goal:9});let s=jump(stage,initialState(),0);expect(s.spring).toEqual(plusFive);s=jump(stage,s,0);expect(s.position).toBe(8);expect(s.spring).toBeNull();s=jump(stage,s,0);expect(s.history.map(h=>h.distance)).toEqual([2,6,1]);expect(s.status).toBe('clear');});
  it('adds five algebraically to a negative distance',()=>{const stage=make({turns:[[2,3],[-2,-4]],springs:{2:plusFive},goal:5});const s=jump(stage,jump(stage,initialState(),0),0);expect(s.history[1].distance).toBe(3);expect(s.status).toBe('clear');});
  it('consumes one-off addition before keeping the multiplier for subsequent jumps',()=>{const stage=make({turns:[[2,3],[1,4],[2,3],[1,4]],springs:{2:plusFive,8:double},goal:14});let s=initialState();for(let i=0;i<4;i++)s=jump(stage,s,0);expect(s.history.map(h=>h.distance)).toEqual([2,6,4,2]);expect(s.status).toBe('clear');});
  it.each([[2,8],[8,2]])('enters either end (%i) and transfers once to %i without bouncing back', (from,to)=>{
    const s=jump(make({turns:[[from,from+1]],warps:{2:8},goal:to}),initialState(),0);
    expect(s.status).toBe('clear');expect(s.position).toBe(to);expect(s.history).toHaveLength(1);expect(s.history[0]).toMatchObject({landing:from,destination:to,distance:from});
  });
  it('can travel out and return through the same pair on separate jumps',()=>{
    const stage=make({turns:[[2,3],[3,5],[-3,-4]],warps:{2:8},key:11,goal:2});
    const path=solve(stage)!;expect(path).toEqual([0,0,0]);
    const state=path.reduce((s,c)=>jump(stage,s,c),initialState());
    expect(state.history.map(h=>[h.landing,h.destination])).toEqual([[2,8],[11,11],[8,2]]);expect(state.hasKey).toBe(true);expect(state.status).toBe('clear');
  });
  it('checks hazards, collects keys and activates springs after reverse transfer',()=>{
    const stage=make({turns:[[8,9],[1,4]],warps:{2:8},key:8,springs:{2:{kind:'add',value:3}},goal:6});
    const one=jump(stage,initialState(),0);expect(one).toMatchObject({position:2,hasKey:true,spring:{kind:'add',value:3}});
    expect(jump(stage,one,0).status).toBe('clear');expect(undo(one)).toEqual(initialState());
    expect(jump({...stage,hazards:[2]},initialState(),0).reason).toBe('トゲに当たった');
    expect(jump({...stage,hazards:[8]},initialState(),0).reason).toBe('トゲに当たった');
  });
  it('checks final position after warp',()=>{expect(jump(make({turns:[[2,3]],warps:{2:8},goal:8}),initialState(),0).status).toBe('clear');});
  it('activates a multiplier at warp exit',()=>{expect(jump(make({warps:{2:8},springs:{8:double}}),initialState(),0)).toMatchObject({spring:null,multiplier:2});});
  it('does not activate a spring at warp entrance',()=>{expect(jump(make({warps:{2:8},springs:{2:double}}),initialState(),0).spring).toBeNull();});
  it('activates an additive spring at warp exit',()=>{const stage=make({warps:{2:8},springs:{8:plusFive},goal:16});expect(jump(stage,jump(stage,initialState(),0),0).status).toBe('clear');});
  it('adds a one-jump bonus after the persistent multiplier without clearing it',()=>{
    const stage=make({turns:[[2,5],[1,4],[2,5],[1,3]],springs:{2:double,4:{kind:'add',value:3}},goal:13});
    let state=initialState();for(let turn=0;turn<4;turn++)state=jump(stage,state,0);
    expect(state.history.map(step=>step.distance)).toEqual([2,2,7,2]);expect(state.multiplier).toBe(2);expect(state.status).toBe('clear');
  });
  it('does not collect a multiplier from a hazardous landing',()=>{
    const stage=make({turns:[[2,3],[1,4],[1,2]],springs:{2:double,4:{kind:'multiply',value:3}},hazards:[4]});
    const before=jump(stage,initialState(),0),failed=jump(stage,before,0);
    expect(failed.status).toBe('failed');expect(failed.multiplier).toBe(2);expect(undo(failed)).toEqual(before);
  });
  it('keeps a multiplier collected through a warp for every remaining turn',()=>{
    const stage=make({turns:[[2,4],[1,3],[2,5]],warps:{2:6},springs:{6:{kind:'multiply',value:3}},goal:15});
    let state=initialState();for(let turn=0;turn<3;turn++)state=jump(stage,state,0);
    expect(state.history.map(step=>step.distance)).toEqual([2,3,6]);expect(state.multiplier).toBe(3);expect(state.status).toBe('clear');
  });
  it('compounds the factor when revisiting the same multiplier and restores it on undo',()=>{
    const stage=make({turns:[[2,4],[1,3],[-1,-2],[1,2]],springs:{2:double},goal:6});
    const one=jump(stage,initialState(),0),two=jump(stage,one,0),three=jump(stage,two,0),four=jump(stage,three,0);
    expect(three.multiplier).toBe(4);expect(four.history.map(step=>step.distance)).toEqual([2,2,-2,4]);expect(four.status).toBe('clear');expect(undo(three)).toEqual(two);
  });
  it('requires a key even at the exact goal',()=>{const stage=make({key:4});const s=jump(stage,jump(stage,initialState(),0),1);expect(s.status).toBe('failed');expect(s.reason).toContain('鍵');});
  it('collects keys on landing and retains them',()=>{const stage=make({goal:7,key:2});const s=jump(stage,jump(stage,initialState(),0),1);expect(s.hasKey).toBe(true);expect(s.status).toBe('clear');});
  it('does not collect a key by passing over it',()=>{expect(jump(make({key:1}),initialState(),1).hasKey).toBe(false);});
  it.each([2,8])('collects a key at warp entrance or exit (%i)',key=>{expect(jump(make({warps:{2:8},key}),initialState(),0).hasKey).toBe(true);});
  it('can collect the key on the final goal tile',()=>{expect(jump(make({turns:[[2,3]],goal:2,key:2}),initialState(),0).status).toBe('clear');});
});
describe('complete undo and reset',()=>{
  it('undoes all state, including key, warp and persistent multiplier',()=>{const stage=make({warps:{2:8},key:8,springs:{8:double}});const before=initialState();const after=jump(stage,before,0);expect(after).toMatchObject({position:8,hasKey:true,spring:null,multiplier:2});expect(undo(after)).toEqual(before);});
  it.each([double,plusFive])('restores a consumed $kind spring',spring=>{const stage=make({springs:{2:spring}});const before=jump(stage,initialState(),0);expect(undo(jump(stage,before,0))).toEqual(before);});
  it('undoes a failed landing after consuming an additive spring',()=>{const stage=make({springs:{2:plusFive},hazards:[8]});const before=jump(stage,initialState(),0);const failed=jump(stage,before,0);expect(failed.status).toBe('failed');expect(failed.spring).toBeNull();expect(undo(failed)).toEqual(before);});
  it('undoes failure and allows another choice',()=>{const stage=make({hazards:[2]});const failed=jump(stage,initialState(),0);const restored=undo(failed);expect(restored.status).toBe('playing');expect(jump(stage,restored,1).position).toBe(4);});
  it('undoes clear and preserves earlier history',()=>{const stage=make();const one=jump(stage,initialState(),0);const clear=jump(stage,one,1);expect(undo(clear)).toEqual(one);});
  it('is a no-op at the start',()=>{const s=initialState();expect(undo(s)).toBe(s);});
  it('retry begins with no key, spring, multiplier or history',()=>{expect(initialState()).toMatchObject({position:0,turn:0,hasKey:false,spring:null,multiplier:1,status:'playing',history:[]});});
});
describe('state search and all 60 stages',()=>{
  it('detects an impossible stage',()=>{expect(solve(make({goal:99}))).toBeNull();});
  it('keeps routes that reach one coordinate with different persistent multipliers',()=>{
    const stage=make({turns:[[2,4],[1,0],[1,2]],springs:{2:double},goal:5});
    expect(solve(stage)).toEqual([1,1,0]);
  });
  it('detects a key-impossible stage',()=>{expect(solve(make({goal:7,key:99}))).toBeNull();});
  it('does not prune useful overshoots or negatives',()=>{expect(solve(make({turns:[[9,11],[-4,-7]],goal:5}))).toEqual([0,0]);});
  it('keeps states with different key and spring effects',()=>{const stage=make({turns:[[2,4],[2,4],[1,2]],key:2,warps:{4:6},springs:{6:double},goal:10});const path=solve(stage);expect(path).not.toBeNull();});
  it('retains 60 existing stage IDs and adds 45 dynamic stages',()=>{expect(STAGES.map(s=>s.id)).toEqual(Array.from({length:105},(_,i)=>i+1));});
  it('keeps stages 1–50 binary and introduces uniform three- and four-choice stages after 50',()=>{
    expect(STAGES.slice(0,50).every(stage=>stage.turns.every(turn=>turn.length===2))).toBe(true);
    expect(STAGES.slice(50,55).every(stage=>stage.turns.every(turn=>turn.length===3))).toBe(true);
    expect(STAGES.slice(55,60).every(stage=>stage.turns.every(turn=>turn.length===4))).toBe(true);
    const extended=STAGES.filter(stage=>stage.turns.some(turn=>turn.length>2));
    expect(extended.length).toBe(10);
    for(const stage of extended){
      const winners=winningPlans(stage);
      stage.turns.forEach((turn,index)=>{
        expect(turn.length).toBe(stage.turns[0].length);expect(new Set(turn).size).toBe(turn.length);
        turn.forEach((distance,choice)=>{expect(Number.isSafeInteger(distance)).toBe(true);expect(winners.some(state=>state.history[index].choice===choice)).toBe(true);});
      });
    }
  });
  it('has no duplicate stage definitions',()=>{const keys=STAGES.map(({turns,goal,hazards,springs,warps,key})=>JSON.stringify({turns,goal,hazards,springs,warps,key}));expect(new Set(keys).size).toBe(STAGES.length);});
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
      for(const turn of stage.turns)states=states.flatMap(state=>turn.map((_,choice)=>jump(stage,state,choice)));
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
  it('requires each new spring or warp mechanic in its introductory stages',()=>{
    for(const stage of STAGES.slice(20,25))expect(solve({...stage,springs:{}})).toBeNull();
    for(const stage of STAGES.slice(25,30))expect(solve({...stage,warps:{}})).toBeNull();
  });
  it.each([[11,0],[16,1],[21,2],[26,3],[31,4]])('stage %i isolates its first new mechanic', (id,mechanic)=>{
    const stage=STAGES[id-1];
    const active=[stage.hazards.length>0,stage.turns.flat().some(distance=>distance<0),Object.keys(stage.springs).length>0,Object.keys(stage.warps).length>0,stage.key!==null];
    expect(active).toEqual(active.map((_,index)=>index===mechanic));expect(solve(stage)).not.toBeNull();
  });
  it.each(STAGES.slice(25,35).map(stage=>[stage.id,stage] as const))('stage %i isolates the first appearance and combines previous mechanics afterward',(_id,stage)=>{
    const winning=winningPlans(stage);expect(winning.length).toBeGreaterThan(0);
    const hasSpring=Object.keys(stage.springs).length>0,hasWarp=Object.keys(stage.warps).length>0,hasBack=stage.turns.flat().some(distance=>distance<0);
    const previous=Number(hasSpring)+Number(hasBack)+Number(stage.hazards.length>0)+(stage.id>=31?Number(hasWarp):0);
    if(stage.id===26||stage.id===31)expect(previous).toBe(0);
    else expect(previous).toBeGreaterThan(0);
    for(const position of Object.keys(stage.springs).map(Number))expect(winning.some(state=>state.history.some(step=>step.destination===position))).toBe(true);
    for(const [from,to] of Object.entries(stage.warps))expect(winning.some(state=>state.history.some(step=>step.landing===Number(from)||step.landing===to))).toBe(true);
    if(hasBack)expect(winning.some(state=>state.history.some(step=>step.distance<0))).toBe(true);
    if(stage.key!==null){
      const key=stage.key;
      const missed=winningPlans({...stage,key:null}).find(state=>state.history.every(step=>step.landing!==key&&step.destination!==key));
      expect(missed,'the key must exclude an otherwise exact-goal plan').toBeDefined();
      const withoutKey=missed!.history.reduce((state,step)=>jump(stage,state,step.choice),initialState());
      expect(withoutKey.position).toBe(stage.goal);expect(withoutKey.reason).toBe('鍵がなかった');
    }
  });
  it.each(STAGES.slice(35,50).map(stage=>[stage.id,stage] as const))('stage %i keeps eight decisions and tightly constrained combinations of mechanics',(_id,stage)=>{
    expect(stage.turns).toHaveLength(8);
    const winning=winningPlans(stage);expect(winning.length).toBeGreaterThan(0);expect(winning.length).toBeLessThanOrEqual(3);
    for(const state of winning){
      expect(state.history.every(step=>step.choice===state.history[0].choice)).toBe(false);
      for(const position of Object.keys(stage.springs).map(Number))expect(state.history.some(step=>step.destination===position)).toBe(true);
      for(const [from,to] of Object.entries(stage.warps).filter(([from])=>!stage.decoyWarps?.includes(Number(from))))expect(state.history.some(step=>step.landing===Number(from)||step.landing===to)).toBe(true);
    }
  });
  it('has spring-only stages with addition, multiplication and both effects',()=>{const stages=STAGES.slice(20,25);for(const stage of stages){expect(stage.hazards).toEqual([]);expect(stage.key).toBeNull();expect(stage.warps).toEqual({});}expect(Object.values(stages[0].springs).every(effect=>effect.kind==='add')).toBe(true);expect(Object.values(stages[2].springs).every(effect=>effect.kind==='multiply')).toBe(true);expect(new Set(Object.values(stages[3].springs).map(effect=>effect.kind)).size).toBe(2);});
  it('uses several real addition amounts and multipliers in introductory and mixed stages',()=>{
    const effects=STAGES.flatMap(stage=>Object.values(stage.springs));
    expect([...new Set(effects.filter(effect=>effect.kind==='add').map(effect=>effect.value))]).toEqual(expect.arrayContaining([2,3,5,7]));
    expect([...new Set(effects.filter(effect=>effect.kind==='multiply').map(effect=>effect.value))]).toEqual(expect.arrayContaining([2,3,4]));
    for(const effect of effects){expect(Number.isSafeInteger(effect.value)).toBe(true);expect(effect.value).toBeGreaterThan(0);}
    expect(STAGES.slice(35).some(stage=>Object.values(stage.springs).some(effect=>effect.kind==='add'&&effect.value!==5))).toBe(true);
    expect(STAGES.slice(35).some(stage=>Object.values(stage.springs).some(effect=>effect.kind==='multiply'&&effect.value!==2))).toBe(true);
  });
  it('puts functioning trap springs on reachable alternative routes while retaining a solution without them',()=>{
    const stages=STAGES.filter(stage=>stage.decoySprings?.length);expect(stages.length).toBeGreaterThan(0);
    for(const stage of stages){
      const springs={...stage.springs};
      for(const position of stage.decoySprings!){expect(springs[position]).toBeDefined();delete springs[position];}
      expect(solve({...stage,springs})).not.toBeNull();
      let states=[initialState()];for(const turn of stage.turns)states=states.flatMap(state=>turn.map((_,choice)=>jump(stage,state,choice)));
      const touches=(state:typeof states[number])=>state.history.some(step=>stage.decoySprings!.includes(step.destination));
      expect(states.some(touches)).toBe(true);
      expect(states.filter(state=>state.status==='clear').some(touches)).toBe(false);
    }
  });
  it.each(STAGES.filter(stage=>stage.decoyWarps?.length).map(stage=>[stage.id,stage] as const))('stage %i has real decoy warps that spoil a winning route but can be avoided',(_id,stage)=>{
    const winners=winningPlans(stage);expect(winners.length).toBeGreaterThan(0);
    const ends=stage.decoyWarps!.flatMap(from=>[from,stage.warps[from]]);
    expect(winners.every(state=>state.history.every(step=>!ends.includes(step.landing)))).toBe(true);
    for(const from of stage.decoyWarps!){
      const to=stage.warps[from];expect(Number.isSafeInteger(to)).toBe(true);expect(to).not.toBe(from);
      const warps={...stage.warps};delete warps[from];
      const witness=winningPlans({...stage,warps}).find(state=>state.history.some(step=>step.landing===from||step.landing===to));
      expect(witness,'removing just this decoy must recover a complete winning plan').toBeDefined();
      let state=initialState(),used=false;
      for(const step of witness!.history){
        const before=state;state=jump(stage,state,step.choice);
        const landing=state.history.at(-1)?.landing;
        if(state.history.length>before.history.length&&(landing===from||landing===to)){
          const partner=landing===from?to:from;
          used=true;expect(state.position).toBe(partner);expect(state.history.at(-1)!.destination).toBe(partner);expect(undo(state)).toEqual(before);
        }
      }
      expect(used).toBe(true);expect(state.status).toBe('failed');
    }
  });
  it('includes stages whose only warps are decoys, without giving decoys different rules',()=>{
    expect(STAGES.some(stage=>stage.decoyWarps?.length&&Object.keys(stage.warps).every(from=>stage.decoyWarps!.includes(Number(from))))).toBe(true);
  });
  it('keeps warp pairs disjoint and navigable in both directions throughout the catalog',()=>{
    for(const stage of STAGES){
      const ends=Object.entries(stage.warps).flatMap(([from,to])=>[Number(from),to]);expect(new Set(ends).size).toBe(ends.length);
      for(const [from,to] of Object.entries(stage.warps)){expect(warpDestination(stage.warps,Number(from))).toBe(to);expect(warpDestination(stage.warps,to)).toBe(Number(from));}
    }
  });
  it.each([28,41,44])('stage %i requires going out and returning through the same warp pair',id=>{
    const stage=STAGES[id-1],winning=winningPlans(stage);expect(winning.length).toBeGreaterThan(0);
    const required=Object.entries(stage.warps).some(([from,to])=>winning.every(state=>state.history.some(step=>step.landing===Number(from)&&step.destination===to)&&state.history.some(step=>step.landing===to&&step.destination===Number(from))));
    expect(required).toBe(true);
  });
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
    let s=initialState();for(const choice of solution!)s=jump(stage,s,choice);expect(s.status).toBe('clear');expect(s.position).toBe(stage.dynamic?stage.dynamic.goal[s.turn%stage.dynamic.goal.length]:stage.goal);if(stage.key!==null)expect(s.hasKey).toBe(true);
    const [low,high]=stageBounds(stage);expect(high-low+1).toBeLessThanOrEqual(256);for(const h of s.history){expect(h.landing).toBeGreaterThanOrEqual(low);expect(h.destination).toBeLessThanOrEqual(high);}
  });
  it('introduces the specified rules by chapter',()=>{for(const s of STAGES){if(s.id<=5)expect(s.turns.length).toBeLessThanOrEqual(4);if(s.id>=11&&s.id<=15)expect(s.hazards.length).toBeGreaterThan(0);if(s.id>=16&&s.id<=20)expect(s.turns.flat().some(x=>x<0)).toBe(true);if(s.id>=21&&s.id<=25)expect(Object.keys(s.springs).length).toBeGreaterThan(0);if(s.id>=26&&s.id<=30)expect(Object.keys(s.warps).length).toBeGreaterThan(0);if(s.id>=31&&s.id<=35)expect(s.key).not.toBeNull();}});
});
